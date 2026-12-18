/** Escapes user input before it is used inside a MongoDB $regex. */
export const escapeRegex = (input: string) => input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
