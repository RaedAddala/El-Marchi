let made = 0;

export function newId(): string {
  made += 1;
  return `ui-${made}`;
}
