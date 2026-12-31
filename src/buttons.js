import { messages } from './i18n.js';

/** Gestures the speaker reports that can be assigned (it keeps the short action press for itself). */
export const GESTURES = { action_hold: 'ACTION_HOLD', volume_up_hold: 'VOL_UP_HOLD', volume_down_hold: 'VOL_DOWN_HOLD' };

export function createButtons({ buttons, confirmations, handle, say, audit, silence, log = console }) {
  return async function press(type) {
    const gesture = GESTURES[type];
    if (!gesture) return;
    // Holding any button stops a ringing alarm or the music, and does nothing else.
    if (silence?.()) return;
    try {
      if (confirmations.current()) {
        const action = buttons.pending[gesture];
        if (action !== 'confirm' && action !== 'cancel') return;
        const accept = action === 'confirm';
        const answer = accept && confirmations.current().phoneOnly
          ? messages(confirmations.language).phoneOnly
          : await confirmations.resolve(accept);
        audit.add({ source: 'button', text: `${type}: ${action}`, answer });
        await say(answer);
      } else if (buttons.idle[gesture]) {
        // The configured phrase is handled like a normal order.
        await say(await handle(buttons.idle[gesture], { source: 'button' }));
      }
    } catch (err) {
      log.error(`button: ${err.message}`);
      audit.add({ source: 'button', text: type, error: err.message });
    }
  };
}
