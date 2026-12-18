import { FRANKEN_COMMANDS, FrankenServer } from './frankenServer.js';
import logger from '../logger.js';

export type FrankenCommand = keyof typeof FRANKEN_COMMANDS;


export async function executeFunction(command: FrankenCommand, arg = 'empty'): Promise<void> {
  logger.debug(`Executing command | command: ${command} | arg: ${arg}`);

  const franken = await (await FrankenServer.get()).waitForFrankenFirmwareConnection();
  // const frankenCommand = funcNameToFrankenCommand[name];
  // if franken disconnects right before a function call this will throw
  // the error will bubble up to the main loop of the device-api-client (protocol handling)
  // and the client will crash disconnecting from device-api - this is safe, it's correctly cleaned-up,
  // deviceApiLoop will take care of reconnecting to device-api
  const response = await franken.callFunction(command, arg);
  logger.debug(response);

  return response;
}
