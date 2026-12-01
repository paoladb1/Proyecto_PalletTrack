import { Routes } from '@angular/router';
import { authGuard } from './auth/auth.guard';
import { AuthComponent } from './auth/auth.component';
import { ShellComponent } from './layout/shell/shell.component';

export const routes: Routes = [
  { path: 'login', component: AuthComponent, title: 'Iniciar sesión | PalletTrack' },
  { path: 'registro', component: AuthComponent, title: 'Crear cuenta | PalletTrack' },
  { path: '', component: ShellComponent, canActivate: [authGuard], children: [
    { path: '', pathMatch: 'full', redirectTo: 'inicio' },
    { path: 'inicio', loadComponent: () => import('./dashboard/dashboard.component').then(m => m.DashboardComponent), title: 'Inicio | PalletTrack' },
    { path: 'productos', loadComponent: () => import('./products/products.component').then(m => m.ProductsComponent), title: 'Productos | PalletTrack' },
    { path: 'ubicaciones', loadComponent: () => import('./locations/locations.component').then(m => m.LocationsComponent), title: 'Ubicaciones | PalletTrack' },
    { path: 'despachos', loadComponent: () => import('./dispatches/dispatches.component').then(m => m.DispatchesComponent), title: 'Despachos | PalletTrack' },
    { path: 'consultas', loadComponent: () => import('./queries/queries.component').then(m => m.QueriesComponent), title: 'Consultas | PalletTrack' },
    { path: 'telemetria', loadComponent: () => import('./telemetry/telemetry.component').then(m => m.TelemetryComponent), title: 'Telemetría | PalletTrack' },
    { path: 'administracion', loadComponent: () => import('./company/company.component').then(m => m.CompanyComponent), title: 'Administración | PalletTrack' },
  ] },
  { path: '**', redirectTo: '' },
];
