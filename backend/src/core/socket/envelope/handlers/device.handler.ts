import type { CommandHandler } from '../dispatcher.js';
import { setState } from '../../../../modules/devices/client-repository.js';
import { addLog } from '../../../../shared/audit/index.js';
import { log } from '../../../../shared/logger/index.js';

export const device: CommandHandler = {
  type: 'device',
  async handle(req, _link, ctx) {
    if (req.action !== 'info') {
      log.warn(`Unknown device action: ${req.action}`);
      ctx.replyError(req.id ?? '', `Unknown device action: ${req.action}`);
      return;
    }
    const data = req.data ?? {};
    setState(ctx.deviceId, 'info', data);
    addLog('DATA', 'DEVICE', `Device info from ${ctx.deviceId}`);
    ctx.replyCommand(req.id ?? '', 'Device info updated');
    ctx.broadcastTyped('device', 'info', { deviceInfo: data });
  },
};
