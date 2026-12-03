import { CommonModule } from '@angular/common';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatTableModule } from '@angular/material/table';
import { InventoryService, Location, Warehouse } from '../data/inventory.service';

@Component({
  selector: 'app-locations',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatTableModule],
  templateUrl: './locations.component.html',
  styleUrl: './locations.component.scss'
})
export class LocationsComponent {
  readonly search = signal('');
  readonly warehouseFormOpen = signal(false);
  readonly locationFormOpen = signal(false);
  readonly error = signal('');
  readonly saving = signal(false);
  readonly editingCode = signal<string | null>(null);
  readonly warehouseName = signal('');
  readonly selectedWarehouseId = signal('');
  readonly columns = ['codigo', 'rack', 'nivel', 'estado', 'acciones'];
  readonly draft: Location = this.emptyLocation();
  readonly filteredLocations = computed(() => {
    const query = this.search().trim().toLocaleLowerCase('es-MX');
    return this.inventory.locations().filter(location => {
      const warehouse = this.inventory.warehouses().find(item => item.id === location.almacenId)?.nombre ?? location.zona;
      return `${location.codigo} ${warehouse} ${location.rack} ${location.nivel}`.toLocaleLowerCase('es-MX').includes(query);
    });
  });

  constructor(readonly inventory: InventoryService) {}

  get locationCount(): number { return this.inventory.locations().length; }
  get availableCount(): number { return this.inventory.locations().filter(item => item.estado === 'Disponible').length; }
  get rackCount(): number { return new Set(this.inventory.locations().map(item => `${item.almacenId}:${item.rack}`)).size; }

  locationsFor(warehouseId: string): Location[] {
    return this.filteredLocations().filter(item => item.almacenId === warehouseId);
  }

  locationCountFor(warehouseId: string): number {
    return this.inventory.locations().filter(item => item.almacenId === warehouseId).length;
  }

  openWarehouseForm(): void {
    this.warehouseName.set('');
    this.error.set('');
    this.warehouseFormOpen.set(true);
  }

  cancelWarehouse(): void {
    this.warehouseFormOpen.set(false);
    this.warehouseName.set('');
    this.error.set('');
  }

  async saveWarehouse(): Promise<void> {
    const nombre = this.warehouseName().trim().replace(/\s+/g, ' ');
    if (!nombre) { this.error.set('Escribe el nombre del almacén.'); return; }
    if (this.inventory.warehouses().some(item => item.nombre.toLocaleLowerCase('es-MX') === nombre.toLocaleLowerCase('es-MX'))) {
      this.error.set('Ya existe un almacén con ese nombre.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    try {
      await this.inventory.saveWarehouse(nombre);
      this.warehouseFormOpen.set(false);
      this.warehouseName.set('');
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No se pudo guardar el almacén.');
    } finally {
      this.saving.set(false);
    }
  }

  async removeWarehouse(warehouse: Warehouse): Promise<void> {
    if (this.inventory.locations().some(item => item.almacenId === warehouse.id)) {
      this.error.set('No se puede eliminar un almacén que todavía contiene ubicaciones.');
      return;
    }
    if (this.inventory.products().some(product => product.almacenes.some(name => name.toLocaleLowerCase('es-MX') === warehouse.nombre.toLocaleLowerCase('es-MX')))) {
      this.error.set('No se puede eliminar un almacén que tiene productos asociados.');
      return;
    }
    if (!window.confirm(`¿Quieres eliminar el almacén ${warehouse.nombre}?`)) return;
    this.saving.set(true);
    this.error.set('');
    try {
      await this.inventory.deleteWarehouse(warehouse.id);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No se pudo eliminar el almacén.');
    } finally {
      this.saving.set(false);
    }
  }

  createLocation(warehouse: Warehouse): void {
    Object.assign(this.draft, this.emptyLocation(), { almacenId: warehouse.id, zona: warehouse.nombre });
    this.selectedWarehouseId.set(warehouse.id);
    this.editingCode.set(null);
    this.error.set('');
    this.locationFormOpen.set(true);
  }

  editLocation(location: Location): void {
    Object.assign(this.draft, location);
    this.selectedWarehouseId.set(location.almacenId);
    this.editingCode.set(location.codigo);
    this.error.set('');
    this.locationFormOpen.set(true);
  }

  cancelLocation(): void {
    Object.assign(this.draft, this.emptyLocation());
    this.selectedWarehouseId.set('');
    this.editingCode.set(null);
    this.error.set('');
    this.locationFormOpen.set(false);
  }

  async saveLocation(): Promise<void> {
    const warehouse = this.inventory.warehouses().find(item => item.id === this.selectedWarehouseId());
    const oldCode = this.editingCode();
    const codigo = this.draft.codigo.trim().toLocaleUpperCase('es-MX');
    const rack = this.draft.rack.trim();
    const nivel = this.draft.nivel.trim();
    if (!warehouse || !codigo || !rack || !nivel || !['Disponible', 'Ocupado'].includes(this.draft.estado)) {
      this.error.set('Completa el código, rack, nivel y estado de la ubicación.');
      return;
    }
    if (!oldCode && this.inventory.locations().some(item => item.codigo.toLocaleUpperCase('es-MX') === codigo)) {
      this.error.set('Ya existe una ubicación con ese código.');
      return;
    }
    const value: Location = { ...this.draft, codigo, almacenId: warehouse.id, zona: warehouse.nombre, rack, nivel };
    this.saving.set(true);
    this.error.set('');
    try {
      await this.inventory.saveLocation(value, oldCode);
      this.cancelLocation();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No se pudo guardar la ubicación.');
    } finally {
      this.saving.set(false);
    }
  }

  async removeLocation(location: Location): Promise<void> {
    if (location.estado === 'Ocupado') { this.error.set('No se puede eliminar una ubicación ocupada. Cámbiala a disponible primero.'); return; }
    if (!window.confirm(`¿Quieres eliminar la ubicación ${location.codigo}?`)) return;
    this.saving.set(true);
    this.error.set('');
    try {
      await this.inventory.deleteLocation(location.codigo);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No se pudo eliminar la ubicación.');
    } finally {
      this.saving.set(false);
    }
  }

  private emptyLocation(): Location {
    return { codigo: '', almacenId: '', zona: '', rack: '', nivel: '', estado: 'Disponible' };
  }
}
