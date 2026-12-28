import { once } from "node:events";
import { rmSync } from "node:fs";

/** Only pass a child owned by this test. A borrowed CDP browser stays open. */
export async function stopChrome(chrome) {
  if (!chrome || chrome.exitCode !== null || chrome.signalCode !== null) return;

  const closed = once(chrome, "close");
  chrome.kill();
  // Escalate a stalled shutdown, but never treat a timeout as proof of exit.
  const force = setTimeout(() => chrome.kill("SIGKILL"), 2000);
  try {
    await closed;
  } finally {
    clearTimeout(force);
  }
}

function removeDirectory(dir) {
  const options = { recursive: true, force: true, maxRetries: 3, retryDelay: 100 };
  try {
    rmSync(dir, options);
  } catch (error) {
    // Node 22 retries rmdir without listing the directory again. A late write
    // by Chrome's network service needs a fresh recursive pass.
    if (error.code !== "ENOTEMPTY") throw error;
    rmSync(dir, options);
  }
}

/** Teardown runs in finally. Report cleanup errors without replacing the test result. */
export async function cleanupBrowser({ session, server, chrome, directories = [] }) {
  try {
    await session?.close();
  } catch (error) {
    console.warn("Could not close browser session", error);
  }
  try {
    server?.close();
  } catch (error) {
    console.warn("Could not close fixture server", error);
  }
  try {
    await stopChrome(chrome);
  } catch (error) {
    console.warn("Could not confirm Chrome shutdown, keeping test directories", directories, error);
    return;
  }
  for (const dir of directories) {
    try {
      removeDirectory(dir);
    } catch (error) {
      console.warn(`Could not remove browser test directory ${dir}`, error);
    }
  }
}
