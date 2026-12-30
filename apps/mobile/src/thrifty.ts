/* “省流量”开关。真正省的地方在引擎里，见 thrift.ts */
import { Box } from './box.ts';
import { engine } from './bridge.ts';

const KEY = 'om.phone.thrift';
export const thrifty = new Box(localStorage.getItem(KEY) === 'on');
export const setThrifty = (on: boolean) => { localStorage.setItem(KEY, on ? 'on' : 'off'); thrifty.set(on); void engine.thrift(on); };
