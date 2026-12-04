import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import Combobox from "./lib/Combobox.svelte";
import ComboboxServerSearchFixture from "./lib/ComboboxServerSearchFixture.svelte";

describe("Combobox selection callbacks", () => {
  it("accepts a single-string onselect handler (Pages report)", async () => {
    let received = "";
    render(Combobox, {
      props: {
        label: "Pays",
        options: [
          { label: "France", value: "fr" },
          { label: "Belgique", value: "be" }
        ],
        onselect: (value: string) => {
          received = value;
        }
      }
    });
    const field = screen.getByLabelText("Pays") as HTMLInputElement;
    await fireEvent.focus(field);
    await fireEvent.mouseDown(screen.getByRole("option", { name: "Belgique" }));
    expect(received).toBe("be");
    expect(field.value).toBe("Belgique");
  });

  it("notifies onselect with the full option before overwriting the input", async () => {
    render(ComboboxServerSearchFixture);
    const field = screen.getByLabelText("Pays") as HTMLInputElement;
    await fireEvent.focus(field);
    await fireEvent.input(field, { target: { value: "fin" } });
    // The server search narrowed the list to the single match.
    expect(screen.queryByRole("option", { name: "France" })).toBeNull();
    await fireEvent.mouseDown(screen.getByRole("option", { name: "Finlande" }));
    // The callback ran before the input was overwritten: it saw the typed
    // query and the full option, not a post-write lookup.
    expect(screen.getByTestId("selection").textContent?.trim()).toBe("fi|fi|fin");
    // The input then shows the selected label.
    expect(field.value).toBe("Finlande");
  });
});
