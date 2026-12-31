"""Bridge between the speaker (ESPHome native API) and Node: JSON lines over stdin/stdout."""
import asyncio, base64, json, sys

from aioesphomeapi import (ZERO_NOISE_PSK, APIClient, Event, EventInfo,
                           VoiceAssistantEventType as Ev)


def emit(**message):
    print(json.dumps(message), flush=True)


async def provision(host, port, key):
    """First pairing: stores our encryption key on the speaker."""
    client = APIClient(host, port, None, noise_psk=ZERO_NOISE_PSK)
    await client.connect(login=True)
    try:
        if not await client.noise_encryption_set_key(key.encode()):
            raise RuntimeError("the speaker rejected the key")
    finally:
        await client.disconnect()


async def open_client(host, port, key, on_stop):
    client = APIClient(host, port, None, noise_psk=key)
    try:
        await client.connect(on_stop=on_stop, login=True)
    except Exception:
        await provision(host, port, key)  # fails if it already holds someone else's key
        client = APIClient(host, port, None, noise_psk=key)
        await client.connect(on_stop=on_stop, login=True)
    return client


async def session(host, port, key, commands):
    closed = asyncio.Event()

    async def on_stop(_expected):
        closed.set()

    client = await open_client(host, port, key, on_stop)
    entities, services = await client.list_entities_services()
    dial = next((s for s in services if s.name == "phone_call"), None)
    account = next((s for s in services if s.name == "phone_account"), None)
    # TECHO5 exposes one event per button ("Action button", "Volume up button"...).
    buttons = {e.key: e.name.removesuffix(" button").replace(" ", "_").lower()
               for e in entities if isinstance(e, EventInfo) and e.name.endswith(" button")}

    def on_state(state):
        if isinstance(state, Event) and state.key in buttons:
            emit(ev="button", type=f"{buttons[state.key]}_{state.event_type}")

    async def start(_conversation, _flags, _settings, phrase, *_):
        emit(ev="start", phrase=phrase)
        return 0  # audio over this same connection

    async def audio(data, *_):
        emit(ev="audio", data=base64.b64encode(data).decode())

    async def stop(abort):
        emit(ev="stop", abort=abort)

    async def finished(_message):
        emit(ev="played")

    client.subscribe_states(on_state)
    client.subscribe_voice_assistant(handle_start=start, handle_stop=stop, handle_audio=audio,
                                     handle_announcement_finished=finished)
    config = await client.get_voice_assistant_configuration(5)
    emit(ev="connected", wake_words=[{"id": w.id, "name": w.wake_word} for w in config.available_wake_words
                                 if not w.id.startswith("vendor_")],  # never Amazon's engine
         active=list(config.active_wake_words), can_call=dial is not None)

    async def run_command(command):
        name = command["cmd"]
        if name == "event":
            client.send_voice_assistant_event(Ev[command["type"]], command.get("data"))
        elif name == "announce":
            await client.send_voice_assistant_announcement_await_response(command["url"], 60, command.get("text", ""))
        elif name == "wake_word":
            await client.set_voice_assistant_configuration([command["id"]])
        elif name == "dial":
            if dial is None:
                raise RuntimeError("this speaker does not offer calls")
            await client.execute_service(dial, {"number": command["number"]})
        elif name == "sip":
            if account is None:
                raise RuntimeError("this speaker does not offer calls")
            await client.execute_service(account, command["account"])

    async def safely(command):
        try:
            await run_command(command)
        except Exception as error:
            emit(ev="error", message=str(error))

    async def consume():
        running = set()
        while True:
            command = await commands.get()
            if command["cmd"] == "announce":  # takes seconds: must not hold up the events
                task = asyncio.create_task(safely(command))
                running.add(task)
                task.add_done_callback(running.discard)
            else:
                await safely(command)

    consumer = asyncio.create_task(consume())
    try:
        await closed.wait()
    finally:
        consumer.cancel()


async def main():
    loop = asyncio.get_running_loop()
    reader = asyncio.StreamReader()
    await loop.connect_read_pipe(lambda: asyncio.StreamReaderProtocol(reader), sys.stdin)
    # The first line carries the address and key (never in arguments or the environment).
    setup = json.loads(await reader.readline())
    commands = asyncio.Queue()

    async def connect_forever():
        while True:
            try:
                await session(setup["host"], setup["port"], setup["key"], commands)
                emit(ev="disconnected")
            except Exception as error:
                emit(ev="error", message=f"Speaker: {error}")
            await asyncio.sleep(5)
            while not commands.empty():
                commands.get_nowait()

    task = asyncio.create_task(connect_forever())
    while line := await reader.readline():
        commands.put_nowait(json.loads(line))
    task.cancel()  # Node has closed: exit


asyncio.run(main())
