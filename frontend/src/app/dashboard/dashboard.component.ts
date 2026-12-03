import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { InventoryService } from '../data/inventory.service';

@Component({ 
  selector: 'app-dashboard', 
  standalone: true, 
  imports: [
    CommonModule, 
    RouterLink, 
    MatButtonModule, 
    MatCardModule], 
    templateUrl: './dashboard.component.html', 
    styleUrl: './dashboard.component.scss' 
  }
)
export class DashboardComponent {
  constructor(readonly inventory: InventoryService) {}
  get totalUnits(): number { return this.inventory.products().filter(item => item.activo !== false).reduce((sum, item) => sum + this.inventory.stock(item), 0); }
  get pendingDispatches(): number { return this.inventory.dispatches().filter(item => item.estado === 'Pendiente').length; }
  get currentDate(): string { return new Intl.DateTimeFormat('es-MX', { dateStyle: 'full' }).format(new Date()); }
}
