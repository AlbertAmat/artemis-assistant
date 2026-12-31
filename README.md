# Asistente personal (un solo contenedor)

Asistente en español, autoalojado, por web y por voz (Echo Dot 5 con TECHO5). El modelo corre en tu Ollama; la transcripción (Whisper) y la voz (Piper), dentro del contenedor.

## Qué hace
Cada función se activa al rellenar sus ajustes en la web.

| Servicio | Funciones | Ajustes |
|---|---|---|
| Nextcloud | crear y listar eventos, buscar ficheros y contactos, llamar a un contacto | `NEXTCLOUD_*` |
| Jellyfin | actualizar la biblioteca (también al terminar una descarga) | `JELLYFIN_*` |
| Plex | actualizar bibliotecas, buscar, qué se está viendo | `PLEX_URL`, `PLEX_TOKEN` |
| Sonarr y Radarr | próximos estrenos y cola (solo lectura) | `SONARR_*`, `RADARR_*` |
| Uptime Kuma | estado de los monitores y aviso de caída y recuperación | `UPTIMEKUMA_URL`, `UPTIMEKUMA_API_KEY` |
| Home Assistant | consultar estados; encender y apagar luces, enchufes, ventiladores y escenas | `HOMEASSISTANT_URL`, `HOMEASSISTANT_TOKEN` |
| Cualquier API HTTP | lo que definas (ver abajo) | `GENERIC_APIS`, `GENERIC_SECRETS` |
| qBittorrent | buscar y descargar, con aviso al terminar | `QBIT_*` |
| Correo | leer sin leer y enviar | `MAIL_*` |
| Unraid, SAI (apcupsd), copias | estado del servidor, batería y última copia | `UNRAID_*`, `UPS_ADDRESS`, `HEARTBEAT_TOKEN` |
| Noticias | titulares de tus fuentes RSS/Atom | `NEWS_FEEDS` |
| Vaultisse | estado, estadísticas y aviso de caída | `VAULTISSE_*` |
| ntfy | avisos y botones de confirmación en el móvil | `NTFY_*`, `PUBLIC_URL` |

Además: recordatorios y temporizadores, y resumen del día (agenda, correo y noticias).

## API propias
En **Integrations → Custom APIs → Add API** puedes añadir las que quieras, una por servicio:

- **Name** y **Description**: la descripción le dice al asistente cuándo usarla.
- **URL**: la ruta completa. `{{algo}}` es un parámetro que se rellena en cada petición (nunca en el nombre del servidor).
- **Method**: `GET` se ejecuta directamente; `POST`, `PUT` y `PATCH` piden confirmación; `DELETE` solo se confirma en el móvil.
- **Authentication**: ninguna, *Bearer token*, usuario y contraseña, o una clave en una cabecera (p. ej. `X-Api-Key`).

El token se guarda cifrado, no vuelve al navegador y solo se envía al servidor para el que se guardó: si cambias de servidor hay que escribirlo otra vez. No se siguen redirecciones.

Con órdenes fijas se llaman con "ejecuta <nombre> <parámetros>".

## Seguridad
- Home Assistant no toca cerraduras, alarmas, puertas ni persianas. Los enchufes sí, sin confirmación: revisa qué hay conectado.
- Descargar y llamar exigen confirmación, comprobada en código y no por el modelo. Enviar un correo solo se confirma en el móvil (necesita ntfy y `PUBLIC_URL`).
- La confirmación es de un solo uso y caduca a los 2 minutos.
- Tras leer correo, noticias, ficheros, el resumen del día o respuestas de Plex, Sonarr, Radarr, Uptime Kuma, Home Assistant o la API genérica, el modelo no puede usar más herramientas en esa petición.
- Un único usuario, contraseña de 12 caracteres o más, sesiones de 12 h y bloqueo de 15 min tras 5 fallos.

## Requisitos
Docker y un Ollama accesible (no hace falta en el modo de órdenes fijas). Para desarrollo, Node 20 o superior.

## Instalar
GitHub construye la imagen en cada cambio de `main` y la publica en `ghcr.io/albertamat/artemis-assistant`. El repositorio es privado, así que hay que iniciar sesión una vez con un [token clásico](https://github.com/settings/tokens) con permiso `read:packages` (pégalo cuando pida la contraseña):

    docker login ghcr.io -u AlbertAmat
    docker pull ghcr.io/albertamat/artemis-assistant:latest
    docker tag ghcr.io/albertamat/artemis-assistant:latest asistente

(O constrúyela tú en la carpeta del proyecto con `docker build -t asistente .`)

    mkdir -p /mnt/user/appdata/asistente-secreto
    openssl rand -hex 32 > /mnt/user/appdata/asistente-secreto/master.key
    chown 1000:1000 /mnt/user/appdata/asistente-secreto/master.key
    chmod 400 /mnt/user/appdata/asistente-secreto/master.key

    docker run -d --name asistente --restart unless-stopped \
      -p 8787:8787 \
      -v asistente-datos:/data \
      -v /mnt/user/appdata/asistente-secreto/master.key:/run/master.key:ro \
      -e MASTER_KEY_FILE=/run/master.key \
      --read-only --tmpfs /tmp \
      --cap-drop ALL --security-opt no-new-privileges \
      asistente

    docker logs asistente     # código para crear tu usuario

Entra en `http://IP:8787`. Todo se configura ahí. El primer arranque descarga los modelos de voz.
Para cambiar el puerto, cambia `-p 9000:8787` y vuelve a crear el contenedor.
Para actualizar, repite `pull` y `tag`, borra el contenedor (`docker rm -f asistente`) y vuelve a ejecutar `docker run`: los datos siguen en el volumen.

## Cifrado
Configuración, usuario, estado y registro van cifrados con AES-256-GCM.
**Guarda una copia de `master.key`**: sin ella no se recupera nada. No la incluyas en la misma copia que los datos.
Quien tenga a la vez los datos y la clave (p. ej. root en el servidor) puede descifrarlos.

## Red
La web va por HTTP: usa LAN de confianza o ponla tras HTTPS (p. ej. `tailscale serve`). No la abras a internet.

## Sin IA: órdenes fijas
En **Integrations → Assistant → Mode** elige *Fixed commands (no AI)*. No hace falta Ollama: cada frase conocida llama directamente a la función y responde al momento. La voz (Whisper y Piper) sigue igual.

Se puede hablar con naturalidad: "oye, ¿puedes apagar la luz del salón, por favor?" vale igual que "apaga la luz del salón". Di **"ayuda"** para oír las órdenes de lo que tengas configurado.

| Para | Ejemplos |
|---|---|
| Luces y enchufes | "enciende la luz del salón", "pon la luz de la cocina", "apaga todas las luces", "apágala", "activa la escena cine" |
| Sensores | "qué temperatura hace en el salón", "está encendida la estufa", "cómo está la puerta" |
| Temporizadores y alarmas | "pon 10 minutos", "temporizador de una hora y media", "despiértame a las siete y media", "cuánto queda", "cancela los avisos" |
| Recordatorios | "recuérdame sacar la basura en media hora", "recuérdame llamar a mamá mañana a las 6 de la tarde" |
| Agenda | "qué tengo mañana", "qué tengo esta semana", "apunta dentista el viernes a las 10 y media" |
| Correo y noticias | "¿tengo correo nuevo?", "léeme las noticias", "resumen del día" |
| Multimedia | "actualiza Plex", "tenemos la peli Alien", "quién está viendo Plex", "qué se estrena esta semana", "cómo van las descargas" |
| Descargas | "quiero descargar Big Buck Bunny", "descarga el segundo", "confirmo descarga" |
| Servidor | "¿va todo bien?", "cómo está el servidor", "cuánto espacio queda", "cómo está el SAI", "cuándo fue la última copia" |
| Contactos | "cuál es el teléfono de Ana", "llama a Ana con mi móvil" |
| API propias | "ejecuta impresora", o solo "impresora" |
| Charla | "hola", "qué hora es", "qué día es", "repite", "gracias" |

Además:
- Si hay varios dispositivos, pregunta cuál y basta con responder "la del techo".
- Se pueden encadenar: "enciende la luz y actualiza Plex".

Limitaciones:
- No razona: una forma de decirlo que no esté prevista no la entiende. Lo que falle queda en **Activity**, y de ahí se pueden añadir órdenes en `src/commands.js`.
- Entiende castellano y algunas formas en catalán e inglés, pero **responde en castellano**.
- No permite redactar correos.
- Las confirmaciones funcionan igual que con IA.

## Ollama
Fuera del contenedor: `ollama pull qwen3:8b` y pon su URL en la web.

El modo pensamiento va **desactivado** para responder antes. Se activa en **Integrations → Ollama → Thinking mode**. Sin GPU, prueba un modelo más pequeño (`qwen3:4b`).

## Configurar el Echo (Echo Dot 5 con TECHO5, sin Fire OS)

> **Aviso:** puede dejar el Echo inservible. Los pasos están contrastados con el código de TECHO5 (30/12/2026, versión `dot-v1.0.120`), pero **no probados con un Echo real** junto a este asistente. TECHO5 es software de terceros que no he auditado entero. Seguirá habiendo código de Amazon de bajo nivel (arranque).

El asistente se conecta directamente al Echo y le pone **su propia clave de cifrado**, así que el Echo tiene que llegar **sin clave**. Por eso se instala con `--for-someone-else`.

### 1. Qué necesitas
- Echo Dot 5 y su cargador (lo alimenta durante todo el proceso). Mira el modelo: **sin reloj** C2N6L4 (`cannoli`) o **con reloj** C4E8S3 (`cheesecake`, mucho menos probado).
- Un PC con Linux (p. ej. Ubuntu) y un cable USB de datos, conectado directo al PC, sin hubs.
- Tres cables soldados o un adaptador de pines a las pistas USB bajo la goma de la base: **D+, D- y GND**. El de 5 V se deja sin conectar y tapado. [Qué pista es cada una](https://github.com/Gamer92000/firebreak/blob/main/docs/cannoli.md#connect-usb). Con `FLEX SIDE` arriba, en la matriz 3×3: **GND** el centro, **D-** justo debajo y **D+** abajo a la izquierda. **Tapa la pista a la derecha del centro**: en el modelo con reloj lleva 12 V. Suelda con el Echo desenchufado.
- El asistente ya instalado y funcionando.

**No conectes el Echo al Wi-Fi antes de instalar:** Amazon podría actualizarlo. No desenchufes nada mientras se esté escribiendo.

### 2. Preparar el PC
    sudo apt install git python3 curl adb fastboot libusb-1.0-0
    curl -LsSf https://astral.sh/uv/install.sh | sh
    . "$HOME/.local/bin/env"

    git clone https://github.com/Gamer92000/firebreak
    git clone https://github.com/HuskerMinion/techo5
    git clone https://github.com/HuskerMinion/techo5-dot

    sudo groupadd -f plugdev
    sudo install -m 644 firebreak/contrib/73-cannoli.rules firebreak/contrib/73-cheesecake.rules /etc/udev/rules.d/
    echo 'SUBSYSTEM=="tty", ATTRS{idVendor}=="1d6b", ATTRS{idProduct}=="0104", MODE="0660", GROUP="dialout", TAG+="uaccess", ENV{ID_MM_DEVICE_IGNORE}="1"' | sudo tee /etc/udev/rules.d/72-techo5.rules
    sudo udevadm control --reload-rules && sudo udevadm trigger
    sudo usermod -aG plugdev,dialout "$USER"

Cierra la sesión y vuelve a entrar. Descarga `techo5-cannoli-rootfs-<versión>.tar.gz` de la [última versión](https://github.com/HuskerMinion/techo5-dot/releases/latest) en la carpeta que contiene los tres proyectos (el mismo fichero para los dos modelos).

### 3. Desbloquear
    cd firebreak
    uv run firebreak unlock --device cannoli       # con reloj: --device cheesecake

Sigue lo que pida. Comprueba después:

    adb devices
    export DOT_SERIAL=$(adb get-serialno)
    adb shell getprop ro.build.lab126.build        # tiene que ser 8349 u 8888

- Sin reloj, con un Fire OS antiguo, ofrece actualizar a 8349. **Es irreversible** y hace falta.
- Con reloj, si no es 8349 ni 8888, sigue [la guía de firebreak](https://github.com/Gamer92000/firebreak/blob/main/docs/cheesecake.md#restore-stock) antes de continuar.

### 4. Instalar TECHO5
    cd ../techo5-dot
    python3 ../techo5/tools/fetch-inputs.py --device dot --dot . --out inputs

    # ensayo: no escribe nada en el Echo
    python3 tools/install-cannoli.py --serial $DOT_SERIAL --rootfs ../techo5-cannoli-rootfs-<versión>.tar.gz --for-someone-else --dry-run

En el ensayo busca la línea `cannoli_hwfixup.ko:`, que debe decir que coincide con el kernel. Si todo va bien, la misma orden sin `--dry-run`:

    python3 tools/install-cannoli.py --serial $DOT_SERIAL --rootfs ../techo5-cannoli-rootfs-<versión>.tar.gz --for-someone-else

Al final: desenchufa la corriente, mantén **Subir volumen**, enchufa y sigue pulsando unos 10 segundos. Es normal que diga `address none yet`. Guarda la carpeta `backups/`.

### 5. Arrancar siempre en TECHO5
Hasta aquí, sin pulsar nada arranca Fire OS. Desenchufa y vuelve a enchufar **sin pulsar nada**.

Solo sin reloj, prueba antes (no escribe nada). Ejecútalo dos veces, enchufando una sin botón y otra con Subir volumen:

    python3 tools/cannoli-boot-default.py --serial $DOT_SERIAL probe

Debe decir `would boot TECHO5` sin botón y `would boot Fire OS` con Subir volumen. Si no, para aquí. Si coincide, arranca Fire OS (sin botón) y ejecuta, en los dos modelos:

    python3 tools/cannoli-boot-default.py --serial $DOT_SERIAL techo5 --reboot

Pide escribir `WRITE`. No desenchufes mientras escribe.

Guía original: [install-cannoli.md](https://github.com/HuskerMinion/techo5-dot/blob/main/docs/install-cannoli.md). No sigas su paso de Home Assistant.

¿Ya tenías TECHO5 instalado con clave? Mantén pulsados **acción + bajar volumen 10 segundos** ("Reset for someone else"). Borra la clave, el Wi-Fi, el nombre, los ajustes y la cuenta SIP, y no se puede deshacer.

### 6. Conectarlo al Wi-Fi
1. Enciéndelo. El anillo respira en naranja.
2. A los 45 segundos parpadea en turquesa: pulsa cualquier botón.
3. Abre [improv-wifi.com](https://www.improv-wifi.com) con Chrome en un equipo con Bluetooth, elige el Echo y envíale tu red.
4. Mira su IP en el router y resérvala para que no cambie.

No lo añadas a Home Assistant: le pondría otra clave. Haz el paso 7 enseguida: mientras no tenga clave, el primero de tu red que se conecte puede ponérsela. El anillo naranja se apaga cuando el asistente se conecta.

### 7. Enlazarlo con el asistente
En la web:

| Dónde | Campo | Valor |
|---|---|---|
| Integrations → Assistant | Public URL | `http://IP_SERVIDOR:8787` (el Echo descarga de ahí el audio) |
| Voice → Echo | Address | `IP_ECHO:6053` |
| Voice → Echo | Wake word | Okay Nabu, Hey Jarvis, Computer… |
| Voice → Language and voice | Language | Spanish, Catalan o English |
| Voice → Language and voice | Voice | una voz del idioma elegido |

Pulsa **Save changes** y vuelve a entrar en **Voice**: debe poner **Connected** y la lista de palabras de activación. El servidor tiene que llegar al puerto 6053 del Echo, y el Echo al 8787 del servidor.

El idioma cambia lo que entiende Whisper, la voz y el idioma en que responde el modelo. Los mensajes fijos (confirmaciones y avisos) siguen en español. Para confirmar por voz valen "confirmo" o "confirm", y "cancela", "cancel·la" o "cancel". La voz solo se puede cambiar así con los motores del propio contenedor; una voz nueva se descarga la primera vez.

### 8. Probar
Di "Okay Nabu, ¿qué hora es?". Lo que diga y responda aparece en **Activity**.

- Si respondes a una pregunta o confirmación, no hace falta repetir la palabra.
- No elijas la palabra "Alexa (Amazon's engine)".
- El audio va por HTTP en la red local, en URLs aleatorias que caducan a los 5 minutos.

### Si no conecta
- **Offline con error de clave:** el Echo ya tiene otra. Haz el reset del paso 5 y repite desde el 6.
- **Has cambiado `master.key` o borrado `/data`:** el asistente ha perdido la clave del Echo. Haz lo mismo.
- **Conecta pero no habla:** revisa Public URL y que el Echo llegue a esa dirección.

### Borrar Fire OS (opcional)
Cuando todo funcione, puedes seguir el apartado **TECHO5 only** de [cannoli-details.md](https://github.com/HuskerMinion/techo5-dot/blob/main/docs/cannoli-details.md). No hay botón para volver.

## Llamadas (SIP)
El Echo llama él mismo con una cuenta SIP (un proveedor VoIP, normalmente de pago, o tu propia centralita). Ver [phone.md](https://github.com/HuskerMinion/techo5/blob/main/docs/phone.md) de TECHO5.
1. En **Voice → SIP calls** rellena Server, Username, Password y, si hace falta, Transport (`tls` por defecto, `tcp` o `udp`). Guarda.
2. Pulsa **Send SIP account to Echo**. Para cerrar sesión, deja Username vacío, guarda y vuelve a enviar.
3. "Okay Nabu, llama a Mamá" → "confirmo". El número sale de los contactos de Nextcloud; a los de España se les quita el +34.
La pulsación corta de acción contesta y cuelga. **No sirve para emergencias.**

Con dos móviles (ver abajo), en **Voice → SIP calls → Which phone to call with** puedes elegir *Ask*: si no dices con cuál, pregunta "¿con tu móvil o con el del servidor?"; responde "el mío" o "el del servidor" y después "confirmo".

### Llamar con tu móvil o con uno conectado al servidor (borrador, sin probar)
En vez de un proveedor: Asterisk (aparte de este contenedor) con `chan_mobile` y un adaptador Bluetooth; los móviles se emparejan con él y el Echo es una extensión SIP suya (`SIP_TRANSPORT=udp` y "Phone without encryption" en el Echo).
El asistente marca `*1número` si dices "con mi móvil", `*2número` si dices "con el del servidor", y el número solo si no dices nada. En `extensions.conf` (`mio` y `servidor` son los nombres en `chan_mobile.conf`):

    [echo]
    exten => _*1X.,1,Dial(Mobile/mio/${EXTEN:2},45)
    exten => _*2X.,1,Dial(Mobile/servidor/${EXTEN:2},45)
    exten => _X.,1,Dial(Mobile/mio/${EXTEN},45)
     same => n,GotoIf($["${DIALSTATUS}" = "CHANUNAVAIL"]?srv)
     same => n,Hangup()
     same => n(srv),Dial(Mobile/servidor/${EXTEN},45)

Unraid no suele traer soporte Bluetooth: cuenta con una VM Linux con el adaptador USB o una Raspberry Pi. Con `udp` la llamada va sin cifrar.

## Botones
| Gesto (mantener 1 s) | En reposo | Con algo pendiente |
|---|---|---|
| Acción | `BUTTON_ACTION_HOLD` (resumen del día) | cancelar |
| Subir volumen | `BUTTON_VOL_UP_HOLD` | confirmar |
| Bajar volumen | `BUTTON_VOL_DOWN_HOLD` | cancelar |

En reposo escribe cualquier frase ("actualiza jellyfin"). La pulsación corta de acción habla o contesta/cuelga llamadas. Mantener subir/bajar volumen también cambia el volumen.
Si sigues manteniendo acción, TECHO5 puede entrar en emparejamiento Bluetooth. **Acción + bajar volumen 10 segundos borra el Echo.**

## Correo, Unraid, copias, Vaultisse
- Correo: Proton Mail Bridge accesible desde el contenedor (plan de pago). `MAIL_SELF_SIGNED=true` no verifica su certificado.
- Unraid: clave API de solo lectura.
- Copias, al final del script de Borg si ha ido bien:
  `curl -fsS -X POST -H "Authorization: Bearer HEARTBEAT_TOKEN" http://IP:8787/heartbeat/borg`
- Vaultisse: `VAULTISSE_STATS_URL` debe devolver JSON, p. ej. `{"users": 12}`.

## No incluido
Música de Nextcloud por el Echo, Proton Calendar y Wazuh.

## Desarrollo

    npm ci && npm test
    MASTER_KEY=$(openssl rand -hex 32) DATA_DIR=./data npm start

Sin `EMBEDDED_VOICE=true` no arrancan Whisper ni Piper: indica `WHISPER_ADDRESS` y `PIPER_ADDRESS` en la web si quieres voz. Cada `MASTER_KEY` nueva deja ilegible el `data/` anterior; guárdala si quieres conservarlo.

Variables que solo se leen del entorno (`docker run -e`): `PORT`, `TZ`, `DATA_DIR`, `MASTER_KEY_FILE` o `MASTER_KEY`, `WHISPER_MODEL` (`small-int8`), `PIPER_VOICE` (voz inicial; la web manda) y `MODELS_DIR`.

## Estructura
    src/server.js     HTTP, sesiones y arranque
    src/agent.js      bucle del modelo y herramientas
    src/confirm.js    confirmaciones
    src/tools/        una integración por fichero
    src/voice/        satélite ESPHome, Wyoming y detección de voz
    src/web/          interfaz
    test/             pruebas (node --test)
