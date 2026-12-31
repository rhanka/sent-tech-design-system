import { ChangeDetectorRef, Component, ElementRef, inject, provideZonelessChangeDetection } from "@angular/core";
import { createApplication } from "@angular/platform-browser";
import { Alert, Badge, Button, ChatThread, ConfirmDialog, EmptyState, Modal, focusChatThread } from "@sentropic/design-system-angular";
import "@sentropic/design-system-angular/styles.css";

class Alignment {
  active = "";
  messages = [{ id: "1", content: "The session is ready." }];
  readonly tones = ["neutral", "success", "warning", "error", "info", "brand"] as const;
  readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly view = inject(ChangeDetectorRef);

  ngAfterViewInit() {
    this.host.querySelector<HTMLElement>('[role="log"]')!.tabIndex = 0;
  }

  updateSession() {
    this.messages = [...this.messages, { id: String(this.messages.length + 1), content: "The session was updated." }];
    this.view.detectChanges();
    focusChatThread(this.host.querySelector<HTMLElement>('[role="log"]')!);
  }
}

Component({
  standalone: true,
  imports: [Alert, Badge, Button, ChatThread, ConfirmDialog, EmptyState, Modal],
  template: `
    <div id="alignment-layout">
      <nav aria-label="Alignment examples">
        <button type="button" class="st-button st-button--primary st-button--md" (click)="active = 'message'">Open message</button>
        <button type="button" class="st-button st-button--primary st-button--md" (click)="active = 'confirmation'">Open confirmation</button>
        <button type="button" class="st-button st-button--primary st-button--md" (click)="active = 'form'">Open form</button>
      </nav>
      <st-empty-state title="No pages yet" message="Your published pages will appear here.">
        <div class="st-empty-state__action"><st-button>Create a page</st-button></div>
      </st-empty-state>
      <st-alert tone="error" title="Page refused" message="This page requires a password." [actions]="true">
        <st-button slot="actions">Review page settings</st-button>
        <st-button slot="actions" variant="secondary">Go back</st-button>
      </st-alert>
      <div>
        <st-button data-case="session-update" (click)="updateSession()">Update session</st-button>
        <st-chat-thread label="Conversation" [messages]="messages" />
        <st-button data-case="reply">Reply</st-button>
      </div>
      <div aria-label="Badge tones" role="group">
        @for (tone of tones; track tone) { <st-badge [tone]="tone">{{ tone }}</st-badge> }
      </div>

      <st-modal [open]="active === 'message'" alignment="center" title="Page is private"
        description="Only you can open this page." (close)="active = ''">
        <st-button slot="footer">Make it public</st-button>
      </st-modal>
      <st-confirm-dialog [open]="active === 'confirmation'" title="Archive the page?" icon="file-check" locale="en-CA"
        (confirm)="active = ''" (cancel)="active = ''">The page will move to your archive.</st-confirm-dialog>
      <st-modal [open]="active === 'form'" alignment="start" title="Your domain" description="For this page only." (close)="active = ''">
        <form id="domain"><label for="domain-name">Domain name</label><input id="domain-name" value="example.ca" /></form>
        <button class="st-button st-button--primary st-button--md" slot="footer" type="submit" form="domain">Continue</button>
      </st-modal>
    </div>
  `,
})(Alignment);

export async function mountAngularAlignment(target: Element) {
  const app = await createApplication({ providers: [provideZonelessChangeDetection()] });
  app.bootstrap(Alignment, target);
}
