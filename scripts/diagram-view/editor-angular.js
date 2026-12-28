// The editor bench uses Angular's actual SSR transfer state and non-destructive hydration.
import "@angular/compiler";
import { Component, provideZonelessChangeDetection, signal } from "@angular/core";
import { bootstrapApplication, provideClientHydration } from "@angular/platform-browser";
import { DiagramView } from "../../packages/components-angular/dist/DiagramView.js";

export function bootstrap(props, providers = [], context) {
  class Example { input = signal(props); }
  Component({
    selector: "diagram-example", standalone: true, imports: [DiagramView],
    template: `<st-diagram-view [scene]="input().scene" [prefix]="input().prefix" [locale]="input().locale"
      [title]="input().title" [editing]="input().editing" [selected]="input().selected"
      (onSnapshot)="input().onSnapshot?.($event)" (onDone)="input().onDone?.($event)"
      (onEditorError)="input().onEditorError?.($event)" (onSelect)="input().onSelect?.($event)" />`,
  })(Example);
  return bootstrapApplication(Example, {
    providers: [provideZonelessChangeDetection(), provideClientHydration(), ...providers],
  }, context);
}

export async function mount(target, props) {
  const app = await bootstrap(props);
  const root = app.components[0].instance;
  return Object.assign(next => { root.input.set(next); app.tick(); }, { destroy: () => app.destroy() });
}
