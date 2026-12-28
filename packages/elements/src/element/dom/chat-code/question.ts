import {
  buildChatQuestionAnswers, chatQuestionFallback, DEFAULT_CHAT_QUESTION_LABELS,
  initialChatQuestionValues, validateChatQuestionField, type ChatQuestionAction, type ChatQuestionActionKind,
  type ChatQuestionField, type ChatQuestionIntent, type ChatQuestionLabelOverrides, type ChatQuestionLabels, type ChatQuestionProperties,
  type ChatQuestionValue
} from "../../../../../components-svelte/src/lib/chat-code.js";
import { ChatCodeElement, h, properties, setText } from "./base.js";

/**
 * `title` is the HTML global attribute on elements: the heading comes from
 * `labels.title`. Like st-chat-permission-request, defaults are English and
 * `labels` localizes (for example with `CHAT_QUESTION_LABELS_FR` from the
 * Svelte package), which keeps the module within its size budget.
 */
export interface StChatQuestion extends Omit<ChatQuestionProperties, "title" | "locale"> { labels?: ChatQuestionLabelOverrides }

const Q = "st-chatQuestion__";
/** Sets or removes an attribute. */
const attr = (node: Element, name: string, value: string | false | undefined) =>
  value ? node.setAttribute(name, value) : node.removeAttribute(name);

interface FieldView { field: ChatQuestionField; inputs: Array<HTMLInputElement | HTMLTextAreaElement>; error: HTMLElement }

/**
 * CLI question form. Renders exactly the fields, options and actions the CLI
 * supplied, in order, and emits one `st-question-answer` intent with the
 * opaque ids unchanged. Anything it cannot reproduce shows a read-only reason
 * and "Answer on the device", with no input. Nothing is focused automatically.
 */
export class StChatQuestion extends ChatCodeElement {
  #values: Record<string, ChatQuestionValue> = {};
  #attempted = false;
  /** Offer of the intent already sent, until the host answers or refuses. */
  #sent: { key: string; error: string | undefined } | undefined;
  #structure = "";
  #target = "";
  #timer: ReturnType<typeof setTimeout> | undefined;
  #views: FieldView[] = [];
  #buttons: HTMLButtonElement[] = [];
  #status = h("p", Q + "meta");
  #alert = h("p", Q + "error");
  #actionBar = h("div", Q + "row");
  readonly #view = (() => {
    const card = h("div", "st-chatQuestion st-chatRequest");
    card.dataset.kind = "question";
    attr(card, "role", "group");
    attr(card, "aria-labelledby", "title");
    const header = h("div", Q + "row");
    const heading = h("div", Q + "stack");
    const title = h("p", Q + "title");
    const blocking = h("p", Q + "meta");
    title.id = "title";
    blocking.id = "blocking";
    heading.append(title, blocking);
    header.append(heading);
    const body = h("div");
    card.append(header, body);
    attr(this.#status, "role", "status");
    attr(this.#alert, "role", "alert");
    attr(this.#actionBar, "role", "group");
    this.root.append(card);
    return { card, title, blocking, body };
  })();

  #texts(): ChatQuestionLabels { return { ...DEFAULT_CHAT_QUESTION_LABELS, ...this.labels }; }

  #deadline() { return typeof this.expiresAt === "string" ? Date.parse(this.expiresAt) : this.expiresAt; }

  #expired() {
    const at = this.#deadline();
    // Fails closed like ChatQuestion.svelte: an unparseable deadline is expired.
    return at !== undefined && !(Date.now() < at);
  }

  #frozen() {
    return Boolean(this.disabled || this.outcome !== undefined || !this.questionId?.trim() || this.#expired());
  }

  #locked() { return this.#frozen() || Boolean(this.pending || this.#sent); }

  #act(action: ChatQuestionAction) {
    // Frozen already covers a missing questionId.
    if (!this.isConnected || this.#locked()) return;
    const kind = action.kind as ChatQuestionActionKind;
    const intent: ChatQuestionIntent = { questionId: this.questionId!, actionId: action.actionId, kind };
    if (this.offerRevision !== undefined) intent.offerRevision = this.offerRevision;
    if (kind === "submit") {
      this.#attempted = true;
      const labels = this.#texts();
      const invalid = this.#views.find((v) => validateChatQuestionField(v.field, this.#values[v.field.fieldId], labels));
      if (invalid) {
        this.render();
        // Focus moves only in answer to the user's own submit.
        invalid.inputs[0]?.focus();
        return;
      }
      intent.answers = buildChatQuestionAnswers(this.fields ?? [], this.#values);
    }
    this.#sent = { key: this.#target, error: this.error };
    this.render();
    this.emit("st-question-answer", intent);
  }

  #edit(field: ChatQuestionField, input: HTMLInputElement | HTMLTextAreaElement) {
    const current = this.#values[field.fieldId];
    const id = input.dataset.optionId;
    if (id === undefined) this.#values[field.fieldId] = input.value;
    else {
      const others = Array.isArray(current) && field.type === "multiple-choice" ? current.filter((x) => x !== id) : [];
      this.#values[field.fieldId] = (input as HTMLInputElement).checked ? [...others, id] : others;
    }
    this.render();
  }

  #build(fields: readonly ChatQuestionField[], actions: readonly ChatQuestionAction[], labels: ChatQuestionLabels) {
    const form = h("form", Q + "stack");
    form.noValidate = true;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const submit = actions.find((action) => action.kind === "submit");
      if (submit) this.#act(submit);
    });
    this.#views = fields.map((field, index) => {
      const text = field.type === "text";
      const id = `f${index}`;
      const wrap = h(text ? "div" : "fieldset", Q + "stack");
      wrap.dataset.fieldId = field.fieldId;
      if (!text) wrap.dataset.fieldType = field.type;
      const legend = h(text ? "label" : "legend", Q + "title");
      if (field.header) legend.append(h("span", Q + "meta", field.header));
      legend.append(h("span", "", field.prompt),
        h("span", Q + "meta", field.required ? labels.required : labels.optional));
      wrap.append(legend);
      if (field.description) wrap.appendChild(h("p", Q + "meta", field.description)).id = id + "-desc";
      const view: FieldView = { field, inputs: [], error: h("p", Q + "error") };
      view.error.id = id + "-error";
      if (text) {
        const input = h(field.multiline ? "textarea" : "input", Q + "input");
        input.id = id + "-input";
        (legend as HTMLLabelElement).htmlFor = input.id;
        input.placeholder = field.placeholder ?? "";
        input.value = (this.#values[field.fieldId] as string | undefined) ?? "";
        // Native required maps to aria-required; noValidate keeps the browser UI out.
        input.required = !!field.required;
        view.inputs.push(input);
        wrap.append(input);
      } else {
        (field.options ?? []).forEach((option, optionIndex) => {
          const row = h("label", Q + "row");
          row.dataset.optionId = option.optionId;
          const input = h("input");
          input.type = field.type === "single-choice" ? "radio" : "checkbox";
          input.name = id;
          input.dataset.optionId = option.optionId;
          input.checked = (this.#values[field.fieldId] as string[] | undefined)?.includes(option.optionId) ?? false;
          const label = h("span", Q + "stack");
          const name = h("span", "", option.label);
          if (option.recommended) name.append(" ", h("strong", Q + "recommended", "(" + labels.recommended + ")"));
          label.append(name);
          if (option.description) {
            const desc = label.appendChild(h("span", Q + "meta", option.description));
            desc.id = `${id}-o${optionIndex}`;
            attr(input, "aria-describedby", desc.id);
          }
          row.append(input, label);
          view.inputs.push(input);
          wrap.append(row);
        });
      }
      for (const input of view.inputs) {
        input.addEventListener(text ? "input" : "change", () => this.#edit(field, input));
      }
      wrap.append(view.error);
      form.append(wrap);
      return view;
    });
    this.#buttons = actions.map((action) => {
      const button = h("button", "", action.label);
      button.type = action.kind === "submit" ? "submit" : "button";
      button.className = `st-button st-button--${action.variant ?? (action.kind === "submit" ? "primary" : "ghost")} st-button--sm`;
      button.dataset.actionId = action.actionId;
      button.dataset.actionKind = action.kind;
      if (action.kind !== "submit") button.onclick = () => this.#act(action);
      return button;
    });
    this.#actionBar.replaceChildren(...this.#buttons);
    form.append(this.#status, this.#alert, this.#actionBar);
    return form;
  }

  protected render() {
    const v = this.#view;
    const labels = this.#texts();
    const open = this.outcome === undefined;
    const code = this.unavailableReason ? "unavailable" : chatQuestionFallback(this.fields, this.actions);
    const target = JSON.stringify([this.questionId, this.offerRevision, this.fields, !code]);
    if (target !== this.#target) {
      // A new question, revision or field set, or leaving the fallback, starts again from the CLI defaults.
      this.#target = target;
      this.#values = code ? {} : initialChatQuestionValues(this.fields ?? []);
      this.#attempted = false;
    }
    // A host response (new target, refusal, pending or outcome) releases the local lock.
    if (this.#sent && (this.#sent.key !== target || this.pending || !open ||
        (this.error && this.error !== this.#sent.error))) this.#sent = undefined;
    const structure = JSON.stringify([target, this.actions, code, this.unavailableReason, labels]);
    if (structure !== this.#structure) {
      this.#structure = structure;
      this.#views = [];
      if (code) {
        const note = h("div", Q + "stack");
        attr(note, "role", "note");
        const device = h("p");
        device.append(h("strong", "", labels.answerOnDevice));
        note.append(h("p", "", this.unavailableReason || labels.unsupported), device);
        v.body.replaceChildren(note);
      } else {
        v.body.replaceChildren(this.#build(this.fields ?? [], this.actions ?? [], labels));
      }
    }
    // Same data-* hooks as ChatQuestion.svelte.
    attr(v.card, "data-question-id", this.questionId);
    v.card.dataset.blocking = String(!!this.isBlocking);
    attr(v.card, "data-outcome", this.outcome);
    attr(v.card, "data-fallback", code);
    attr(v.card, "aria-describedby", this.isBlocking && "blocking");
    setText(v.title, labels.title);
    setText(v.blocking, labels.blocking);
    v.blocking.hidden = !this.isBlocking;
    clearTimeout(this.#timer);
    if (code) return;

    const expired = open && this.#expired();
    const frozen = this.#frozen();
    const locked = this.#locked();
    const waiting = locked && !frozen;
    for (const { field, inputs, error } of this.#views) {
      const value = this.#values[field.fieldId];
      const message = this.#attempted ? validateChatQuestionField(field, value, labels) : undefined;
      setText(error, message ?? "");
      error.hidden = !message;
      const describedBy = [field.description && error.id.replace("error", "desc"), message && error.id]
        .filter(Boolean).join(" ");
      const owner = field.type === "text" ? inputs[0]! : error.parentElement!;
      attr(owner, "aria-describedby", describedBy);
      for (const input of inputs) {
        input.disabled = locked;
        attr(input, "aria-invalid", message && "true");
      }
    }
    const status = this.outcome === "applied" ? labels.applied : this.outcome === "uncertain" ? labels.uncertain
      : expired ? labels.expired : waiting ? labels.pending : "";
    setText(this.#status, status);
    this.#status.hidden = !status;
    setText(this.#alert, status ? "" : this.error ?? "");
    this.#alert.hidden = !!status || !this.error;
    this.#actionBar.hidden = !open;
    attr(this.#actionBar, "aria-label", labels.actions);
    attr(this.#actionBar, "aria-busy", String(waiting));
    for (const button of this.#buttons) {
      button.disabled = frozen;
      // aria-disabled keeps focus on the pressed button while the host decides.
      attr(button, "aria-disabled", waiting && "true");
    }
    const at = this.#deadline();
    if (open && !expired && at !== undefined) {
      this.#timer = setTimeout(() => this.isConnected && this.render(), Math.min(at - Date.now() + 1, 2 ** 31 - 1));
    }
  }

  disconnectedCallback() { clearTimeout(this.#timer); }
}
properties(StChatQuestion, [
  "questionId", "offerRevision", "isBlocking", "actions", "fields", "expiresAt", "disabled", "pending", "outcome",
  "error", "unavailableReason", "labels"
]);
