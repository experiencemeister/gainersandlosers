import type { Brief, Person } from "../types.ts";

/**
 * Delivery. iMessage is the UI (per Lauren's one hard requirement). The core
 * never knows how a message is sent — it just hands a Brief + recipients to a
 * Messenger. On the Mac mini this is wired to the existing Photon/Spectrum
 * iMessage bridge; everywhere else (tests, dev, CI) it's the dry-run logger.
 */
export interface Messenger {
  send(to: Person, brief: Brief): Promise<void>;
}

/** Prints what *would* be sent. Default everywhere except the real Mac mini. */
export class DryRunMessenger implements Messenger {
  constructor(private readonly log: (msg: string) => void = console.log) {}

  async send(to: Person, brief: Brief): Promise<void> {
    this.log(`\n──── iMessage → ${to.name} (${to.phone}) [${brief.kind}] ────`);
    this.log(brief.text);
  }
}

/**
 * Real iMessage delivery on the Mac mini.
 *
 * The existing Donna stack already sends iMessage via Photon/Spectrum; the
 * cleanest seam is to shell out to whatever CLI/bridge command that stack
 * exposes. Provide the command template via `HM_IMESSAGE_CMD`, using
 * `{phone}` and reading the body from stdin, e.g.
 *
 *   HM_IMESSAGE_CMD="imsg-send --to {phone}"
 *
 * Kept as a documented seam so Phase 0 stays runnable/testable off-device.
 */
export class IMessageBridgeMessenger implements Messenger {
  constructor(private readonly commandTemplate: string) {}

  async send(to: Person, brief: Brief): Promise<void> {
    const { spawn } = await import("node:child_process");
    const cmd = this.commandTemplate.replace("{phone}", to.phone);
    const [bin, ...args] = cmd.split(/\s+/);
    await new Promise<void>((resolve, reject) => {
      const child = spawn(bin, args, { stdio: ["pipe", "inherit", "inherit"] });
      child.on("error", reject);
      child.on("close", (code) =>
        code === 0 ? resolve() : reject(new Error(`iMessage bridge exited ${code}`)),
      );
      child.stdin.end(brief.text);
    });
  }
}

/** Send one brief to every recipient, isolating per-recipient failures. */
export async function broadcast(messenger: Messenger, recipients: Person[], brief: Brief): Promise<void> {
  await Promise.all(
    recipients.map(async (p) => {
      try {
        await messenger.send(p, brief);
      } catch (err) {
        console.error(`[delivery] failed to text ${p.name}:`, (err as Error)?.message ?? err);
      }
    }),
  );
}
