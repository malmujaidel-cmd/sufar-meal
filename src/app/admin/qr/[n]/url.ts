/**
 * The address printed in a code. Upper case so the code uses the compact alphanumeric mode
 * (fewer modules, easier to scan on an envelope); hosts and these paths are case-insensitive.
 */
export const codeUrl = (baseUrl: string, n: number) => (n === 0 ? baseUrl : `${baseUrl}/${n}`).toUpperCase();
