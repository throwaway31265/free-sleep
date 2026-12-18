import express, { Request, Response } from 'express';
import { executeFunction } from '../../8sleep/deviceApi.js';


import { FRANKEN_COMMANDS } from '../../8sleep/frankenServer.js';

const router = express.Router();

router.post('/execute', async (req: Request, res: Response) => {
  const { command, arg } = req.body as { command?: unknown; arg?: string };

  // Basic validation
  if (typeof command !== 'string' || !Object.keys(FRANKEN_COMMANDS).includes(command)) {
    res.status(400).send('Invalid command');
    return;
  }

  // Execute the 8sleep command
  await executeFunction(command as keyof typeof FRANKEN_COMMANDS, arg || 'empty');

  // Respond with success
  res.json({ success: true, message: `Command '${command}' executed successfully.` });
  return;
});

export default router;
