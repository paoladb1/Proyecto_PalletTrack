import { CommonModule } from '@angular/common';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { InventoryService } from '../data/inventory.service';

@Component({ selector: 'app-telemetry', standalone: true, imports: [CommonModule, FormsModule, MatCardModule, MatFormFieldModule, MatSelectModule, MatTableModule], templateUrl: './telemetry.component.html', styleUrl: './telemetry.component.scss' })
export class TelemetryComponent {
  readonly scanner = signal('Todos'); readonly range = signal('24h'); readonly columns = ['escaner', 'tarima', 'fecha', 'bateria'];
  readonly filtered = computed(() => { const hours = this.range() === '24h' ? 24 : this.range() === '7d' ? 168 : Infinity; const cutoff = Date.now() - hours * 3600000; return this.inventory.telemetry().filter(item => (this.scanner() === 'Todos' || item.escaner === this.scanner()) && new Date(item.fecha).getTime() >= cutoff); });
  constructor(readonly inventory: InventoryService) {}
  formatDate(value: string): string { return new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)); }
}
