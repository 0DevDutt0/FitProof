/** Something is wrong with the settings. Its message is safe to log. */
export class ConfigError extends Error {
  override name = "ConfigError";
}

const MIN_SECRET_CHARS = 32;

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new ConfigError(`${name} is not set. See .env.example.`);
  return value;
}

export function requireSecret(name: string): string {
  const secret = requireEnv(name);
  if (secret.length < MIN_SECRET_CHARS) {
    throw new ConfigError(`${name} needs at least ${MIN_SECRET_CHARS} characters.`);
  }
  return secret;
}
