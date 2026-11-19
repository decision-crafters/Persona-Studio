// 007 T005: a minimal workflow proving the engine runs in tests (Local World).
export async function smokeWorkflow(input: string) {
  "use workflow";
  const upper = await upperStep(input);
  return `${upper}!`;
}

async function upperStep(s: string) {
  "use step";
  return s.toUpperCase();
}
