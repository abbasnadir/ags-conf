/** Gets the words after the command. Answers "ok" unless it returns something else. */
export type Command = (...args: string[]) => string | void
export type Commands = Record<string, Command>
