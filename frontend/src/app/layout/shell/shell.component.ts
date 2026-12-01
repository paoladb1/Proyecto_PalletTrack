import { Component } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatSidenavModule } from '@angular/material/sidenav';
import { AuthService } from '../../auth/auth.service';

@Component({
  selector: 'app-shell', standalone: true,
  imports: [MatButtonModule, MatSidenavModule, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent {
  readonly links = [
    { path: '/inicio', label: 'Inicio', short: 'IN' },
    { path: '/productos', label: 'Catálogo de productos', short: 'PR' },
    { path: '/ubicaciones', label: 'Catálogo de ubicaciones', short: 'UB' },
    { path: '/despachos', label: 'Despachos QR', short: 'QR' },
    { path: '/telemetria', label: 'Telemetría y auditoría', short: 'TE' },
    { path: '/consultas', label: 'Consultas', short: 'CO' },
    { path: '/administracion', label: 'Administración', short: 'AD' },
  ];
  constructor(readonly auth: AuthService, private readonly router: Router) {}
  get title(): string { return this.links.find(link => this.router.url.startsWith(link.path))?.label ?? 'PalletTrack'; }
  async logout(): Promise<void> { this.auth.logout(); await this.router.navigateByUrl('/login'); }
}
