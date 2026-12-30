import { mount } from "svelte";
import Example from "../../../../apps/docs/src/routes/components/confirm-dialog/Example.svelte";

const locale = new URLSearchParams(location.search).get("locale") ?? "en-CA";
document.documentElement.lang = locale;
mount(Example, { target: document.querySelector("#example")!, props: { locale } });
