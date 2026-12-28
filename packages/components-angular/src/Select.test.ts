// @vitest-environment jsdom
import "@angular/compiler";
import { TestBed } from "@angular/core/testing";
import { BrowserTestingModule, platformBrowserTesting } from "@angular/platform-browser/testing";
import { describe, expect, it } from "vitest";
import { Select } from "../dist/Select.js";

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());

const options = [{ value: "a", label: "Atlas" }, { value: "b", label: "Books" }];

function mount(inputs: Partial<Select>) {
  const fixture = TestBed.createComponent(Select);
  const update = (values: Partial<Select>) => {
    for (const [key, value] of Object.entries(values)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
  };
  update(inputs);
  const select: HTMLSelectElement = fixture.nativeElement.querySelector("select");
  return { select, update };
}

describe("Select option selection", () => {
  it("selects a matching model and follows a changed value", () => {
    const { select, update } = mount({ options, modelValue: "b" });
    expect(select.selectedIndex).toBe(1);
    update({ modelValue: "a" });
    expect(select.value).toBe("a");
  });

  it("selects a matching option added after the value", async () => {
    const { select, update } = mount({ options: options.slice(0, 1), value: "b" });
    update({ options: await Promise.resolve(options) });
    expect(select.selectedIndex).toBe(1);
    expect(select.value).toBe("b");
  });

  it("returns to the disabled placeholder when the value is cleared", () => {
    const { select, update } = mount({ options, placeholder: "Choose…" });
    expect(select.selectedOptions[0]?.disabled).toBe(true);
    update({ modelValue: "b" });
    expect(select.selectedIndex).toBe(2);
    update({ modelValue: "" });
    expect(select.selectedIndex).toBe(0);
  });

  it("keeps the browser's first available choice without a value or placeholder", () => {
    const { select } = mount({ options });
    expect(select.selectedIndex).toBe(0);
    expect(select.value).toBe("a");
  });
});
