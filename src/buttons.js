/** Gestos que el Echo nos comunica y podemos asignar (la pulsación corta de acción la usa él). */
export const GESTURES = { action_hold: 'ACTION_HOLD', volume_up_hold: 'VOL_UP_HOLD', volume_down_hold: 'VOL_DOWN_HOLD' };
export const PENDING_DEFAULTS = { ACTION_HOLD: 'cancelar', VOL_UP_HOLD: 'confirmar', VOL_DOWN_HOLD: 'cancelar' };

export function createButtons({ buttons, confirmations, handle, say, audit, log = console }) {
  return async function press(type) {
    const gesture = GESTURES[type];
    if (!gesture) return;
    try {
      if (confirmations.current()) {
        const action = buttons.pending[gesture];
        if (action !== 'confirmar' && action !== 'cancelar') return;
        const accept = action === 'confirmar';
        const answer = accept && confirmations.current().phoneOnly
          ? 'Eso solo se puede confirmar en el móvil.'
          : await confirmations.resolve(accept);
        audit.add({ source: 'botón', text: `${type}: ${action}`, answer });
        await say(answer);
      } else if (buttons.idle[gesture]) {
        // La frase configurada se trata como una orden normal.
        await say(await handle(buttons.idle[gesture], { source: 'botón' }));
      }
    } catch (err) {
      log.error(`botón: ${err.message}`);
      audit.add({ source: 'botón', text: type, error: err.message });
    }
  };
}
