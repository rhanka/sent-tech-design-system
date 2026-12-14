// Fixture of the Search accessible-name check: the BUILT package
// (packages/components-preact/dist) and its published component stylesheet,
// with a CONTROLLED field so the clear button appears as soon as the field
// carries text — the `{#if value}` rule of the Svelte baseline, which the port
// reproduces.
//
// `?legacy=1` renders the negative control instead: the markup the port shipped
// before review r2, with the clear button INSIDE the label. The check asserts
// that Chromium announces that field as "Search invoices Clear search", which is
// what proves the passing assertion is able to fail.
//
// `h()` rather than JSX: the fixture build runs with no preset plugin, exactly
// like the visual-parity fixture beside it.
import { h, render } from "preact";
import { useState } from "preact/hooks";
import { Search } from "../../../../dist/index.js";
import "../../../../dist/styles.css";

function Harness() {
  const [value, setValue] = useState("");
  return h(Search, {
    id: "invoice-search",
    label: "Search invoices",
    size: "md",
    value,
    onChange: (event) => setValue(event.currentTarget.value),
    onClear: () => setValue(""),
  });
}

function LegacyField() {
  return h("div", { class: "st-field" }, [
    h("label", { class: "st-field__control", for: "legacy-search" }, [
      h("span", { class: "st-field__label" }, "Search invoices"),
      h("span", { class: "st-search st-search--md" }, [
        h("span", { class: "st-search__icon", "aria-hidden": "true" }),
        h("input", {
          id: "legacy-search",
          class: "st-search__control st-search__input",
          type: "search",
          value: "facture",
        }),
        h(
          "button",
          { type: "button", class: "st-search__clear", "aria-label": "Clear search" },
          "\u00d7",
        ),
      ]),
    ]),
  ]);
}

const legacy = new URLSearchParams(location.search).get("legacy") === "1";
render(h(legacy ? LegacyField : Harness, null), document.getElementById("root"));

document.documentElement.dataset.ready = "1";
