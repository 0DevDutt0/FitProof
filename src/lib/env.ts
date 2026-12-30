/** Something is wrong with the settings. Its message is safe to log. */
export class ConfigError extends Error {
  override name = "ConfigError";
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new ConfigError(`${name} is not set. See .env.example.`);
  return value;
}
