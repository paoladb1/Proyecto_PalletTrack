import { CommonModule } from '@angular/common';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { InventoryService, Location } from '../data/inventory.service';

@Component({ selector: 'app-locations', standalone: true, imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatTableModule], templateUrl: './locations.component.html', styleUrl: './locations.component.scss' })
export class LocationsComponent {
  readonly search = signal(''); readonly formOpen = signal(false); readonly error = signal(''); readonly editingCode = signal<string | null>(null);
  readonly columns = ['codigo', 'zona', 'rack', 'nivel', 'estado', 'acciones'];
  readonly draft: Location = this.emptyLocation();
  readonly filtered = computed(() => { const q = this.search().trim().toLocaleLowerCase('es-MX'); return this.inventory.locations().filter(item => `${item.codigo} ${item.zona} ${item.rack} ${item.nivel}`.toLocaleLowerCase('es-MX').includes(q)); });
  constructor(readonly inventory: InventoryService) {}
  get zones(): number { return new Set(this.inventory.locations().map(item => item.zona)).size; }
  get racks(): number { return new Set(this.inventory.locations().map(item => item.rack)).size; }
  create(): void { Object.assign(this.draft, this.emptyLocation()); this.editingCode.set(null); this.error.set(''); this.formOpen.set(true); }
  edit(item: Location): void { Object.assign(this.draft, item); this.editingCode.set(item.codigo); this.error.set(''); this.formOpen.set(true); }
  cancel(): void { Object.assign(this.draft, this.emptyLocation()); this.editingCode.set(null); this.error.set(''); this.formOpen.set(false); }
  save(): void {
    const oldCode = this.editingCode(); const code = this.draft.codigo.trim().toLocaleUpperCase('es-MX');
    if (!code || !this.draft.zona.trim() || !this.draft.rack.trim() || !this.draft.nivel.trim()) { this.error.set('Completa todos los campos.'); return; }
    if (!oldCode && this.inventory.locations().some(item => item.codigo.toLocaleUpperCase('es-MX') === code)) { this.error.set('Ya existe una ubicación con ese código.'); return; }
    const value = { ...this.draft, codigo: code, zona: this.draft.zona.trim(), rack: this.draft.rack.trim(), nivel: this.draft.nivel.trim() };
    this.inventory.locations.update(items => oldCode ? items.map(item => item.codigo === oldCode ? value : item) : [...items, value]); this.inventory.saveLocations(); this.cancel();
  }
  remove(item: Location): void {
    if (item.estado === 'Ocupado') { this.error.set('No se puede eliminar una ubicación ocupada. Cámbiala a disponible primero.'); return; }
    if (!window.confirm(`¿Quieres eliminar la ubicación ${item.codigo}?`)) return;
    this.inventory.locations.update(items => items.filter(row => row.codigo !== item.codigo)); this.inventory.saveLocations();
  }
  private emptyLocation(): Location { return { codigo: '', zona: '', rack: '', nivel: '', estado: 'Disponible' }; }
}
