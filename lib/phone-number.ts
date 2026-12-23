/** A US number the way people write it. Other numbers stay as they are. */
export const readable = (number: string) => number.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3");
