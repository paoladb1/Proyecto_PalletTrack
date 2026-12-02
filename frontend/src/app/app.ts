import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AuthService } from './auth/auth.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  styles: [`
    .startup-error {
      max-width: 640px;
      margin: 12vh auto;
      padding: 32px;
      border: 1px solid #e3e7ed;
      border-radius: 12px;
      background: #fff;
      color: #18212f;
      font: 16px/1.5 Inter, Segoe UI, sans-serif;
    }
    .startup-error button {
      padding: 10px 16px;
      border: 0;
      border-radius: 6px;
      background: #1459a6;
      color: #fff;
      cursor: pointer;
    }
  `],
  template: `
    @if (auth.initializationError()) {
      <main class="startup-error" role="alert">
        <h1>No se pudo iniciar PalletTrack</h1>
        <p>{{ auth.initializationError() }}</p>
        <p>En desarrollo, inicia también el servidor API con <code>npm.cmd run start:server</code> y reinicia Angular.</p>
        <button type="button" (click)="retry()">Reintentar</button>
      </main>
    } @else {
      <router-outlet />
    }
  `
})
export class App {
  readonly auth = inject(AuthService);

  async retry(): Promise<void> {
    try {
      await this.auth.initialize();
    } catch {
      // The initialization error is displayed above.
    }
  }
}
