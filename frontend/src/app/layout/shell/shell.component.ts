import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatSidenavModule } from '@angular/material/sidenav';
import { AuthService } from '../../auth/auth.service';
import { InventoryService } from '../../data/inventory.service';

@Component({
  selector: 'app-shell', standalone: true,
  imports: [MatButtonModule, MatSidenavModule, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent implements OnInit {
  readonly loadingData = signal(true);
  readonly loadError = signal('');
  readonly isMobile = signal(false);
  readonly menuOpen = signal(false);
  readonly links = [
    { path: '/inicio', label: 'Inicio', short: 'IN' },
    { path: '/productos', label: 'Catálogo de productos', short: 'PR' },
    { path: '/ubicaciones', label: 'Catálogo de ubicaciones', short: 'UB' },
    { path: '/despachos', label: 'Despachos QR', short: 'QR' },
    { path: '/telemetria', label: 'Telemetría y auditoría', short: 'TE' },
    { path: '/consultas', label: 'Consultas', short: 'CO' },
    { path: '/administracion', label: 'Administración', short: 'AD' },
  ];
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);

  constructor(readonly auth: AuthService, private readonly router: Router, private readonly inventory: InventoryService) {}

  async ngOnInit(): Promise<void> {
    this.breakpointObserver.observe('(max-width: 650px)')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ matches }) => {
        this.isMobile.set(matches);
        if (!matches) this.menuOpen.set(false);
      });
    await this.loadInventory();
  }

  toggleMenu(): void { this.menuOpen.update(open => !open); }
  closeMenu(): void { this.menuOpen.set(false); }

  async loadInventory(): Promise<void> {
    this.loadingData.set(true);
    this.loadError.set('');
    try {
      await this.inventory.loadAll();
    } catch (error) {
      this.loadError.set(error instanceof Error ? error.message : 'No se pudieron cargar los datos de Supabase.');
    } finally {
      this.loadingData.set(false);
    }
  }
  get title(): string { return this.links.find(link => this.router.url.startsWith(link.path))?.label ?? 'PalletTrack'; }
  async logout(): Promise<void> {
    this.closeMenu();
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}
