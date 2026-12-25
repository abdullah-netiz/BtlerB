import { UserError } from '../types.ts';
import type { Agent } from './agent.ts';
import { claude } from './claude.ts';
import { command } from './command.ts';

/** To support another agent, write its file and add it here. */
const agents = new Map<string, Agent>([claude, command].map((agent) => [agent.name, agent]));

export function getAgent(name: string): Agent {
  const agent = agents.get(name);
  if (!agent) throw new UserError(`Unknown agent "${name}". Available: ${[...agents.keys()].join(', ')}`);
  return agent;
}
