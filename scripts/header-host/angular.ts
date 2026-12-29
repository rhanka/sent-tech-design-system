import "@angular/compiler";
import { Component, createComponent, provideZonelessChangeDetection } from "@angular/core";
import { createApplication } from "@angular/platform-browser";
import { Header } from "../../packages/components-angular/src/Header.js";
import { hostReady } from "../../packages/components-angular/src/host-bridge.js";
import { links, start } from "./fixture.js";

interface Options {
  id: string;
  hidden?: boolean;
  key?: number;
  content: string;
  sticky: boolean;
  hostMode: "auto" | "preserve";
}

@Component({
  standalone: true,
  imports: [Header],
  template: `
    @for (key of settings.hidden ? [] : [settings.key]; track key) {
    <st-header [attr.id]="settings.id" brand="DS" title="Field guide"
      [sticky]="settings.sticky" [hostMode]="settings.hostMode"
      [navigation]="settings.content === 'all' ? navigation : []"
      [account]="settings.content === 'account' ? account : undefined">
      @if (settings.content === 'all') {
        <input slot="actions" aria-label="Page field" placeholder="Find in guide">
      }
      @if (settings.content === 'all') {
        <button slot="actions" type="button" data-open-dialog>Settings</button>
      }
      @if (settings.content === 'children') {
        <input aria-label="Page field">
      }
    </st-header>
    }
  `,
})
class Fixture {
  settings!: Options;
  readonly navigation = links.map((label) => ({ label, href: "#section-1" }));
  readonly account = { name: "Editor" };
}

const app = await createApplication({ providers: [provideZonelessChangeDetection()] });
start((target: Element, initial: Options) => {
  const component = createComponent(Fixture, { hostElement: target, environmentInjector: app.injector });
  app.attachView(component.hostView);
  component.instance.settings = initial;
  app.tick();
  return {
    update(props: Partial<Options>) {
      Object.assign(component.instance.settings, props);
      component.changeDetectorRef.detectChanges();
      app.tick();
    },
    destroy() { component.destroy(); },
  };
}, hostReady);
