import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatTableModule } from '@angular/material/table';
import { InventoryService, Product } from '../data/inventory.service';
import { InventoryRepository } from '../data/inventory.repository';

@Component({
  selector: 'app-products',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatTableModule],
  templateUrl: './products.component.html',
  styleUrl: './products.component.scss'
})
export class ProductsComponent implements OnInit {
  readonly search = signal('');
  readonly formOpen = signal(false);
  readonly error = signal('');
  readonly loadError = signal('');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly editingSku = signal<string | null>(null);
  readonly selectedWarehouse = signal('');
  readonly transferProduct = signal<Product | null>(null);
  readonly transferOrigin = signal('');
  readonly transferDestination = signal('');
  readonly transferQuantity = signal(1);
  readonly transferId = signal('');
  readonly transferError = signal('');
  readonly transferMessage = signal('');
  readonly columns = ['sku', 'producto', 'unidad', 'stock', 'almacenes', 'estado', 'acciones'];
  readonly draft: Product = this.emptyProduct();
  readonly filtered = computed(() => {
    const query = this.search().trim().toLocaleLowerCase('es-MX');
    return this.inventory.products().filter(item => `${item.sku} ${item.producto} ${item.unidad} ${item.almacenes?.join(' ') || ''} `.toLocaleLowerCase('es-MX').includes(query));
  });

  constructor(readonly inventory: InventoryService, private readonly repository: InventoryRepository) {}

  async ngOnInit(): Promise<void> {
    try {
      await this.inventory.loadAll();
    } catch (error) {
      this.loadError.set(this.errorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      await this.inventory.loadAll();
    } catch (error) {
      this.loadError.set(this.errorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  get activeCount(): number { return this.inventory.products().filter(item => item.activo !== false).length; }
  get inactiveCount(): number { return this.inventory.products().filter(item => item.activo === false).length; }
  get totalUnits(): number { return this.inventory.products().filter(item => item.activo !== false).reduce((sum, item) => sum + this.inventory.stock(item), 0); }
  warehouseNames(names: string[] = []): string {
    return names.join(', ') || '—';
  }

  get transferOrigins(): string[] {
    const product = this.transferProduct();
    return (product?.almacenes ?? []).filter(name => Number(product?.existencias[name] ?? 0) > 0);
  }

  get transferDestinations(): string[] {
    return this.inventory.warehouses().map(warehouse => warehouse.nombre).filter(name => name !== this.transferOrigin());
  }

  get transferOriginStock(): number {
    const product = this.transferProduct();
    return Number(product?.existencias[this.transferOrigin()] ?? 0);
  }

  startTransfer(product: Product): void {
    const origin = product.almacenes.find(name => Number(product.existencias[name] ?? 0) > 0) ?? '';
    const destination = this.inventory.warehouses().find(item => item.nombre !== origin)?.nombre ?? '';
    this.transferProduct.set(product);
    this.transferOrigin.set(origin);
    this.transferDestination.set(destination);
    this.transferQuantity.set(1);
    this.transferId.set(crypto.randomUUID());
    this.transferError.set('');
    this.transferMessage.set('');
  }

  changeTransferOrigin(name: string): void {
    this.transferOrigin.set(name);
    if (this.transferDestination() === name) {
      this.transferDestination.set(this.inventory.warehouses().find(item => item.nombre !== name)?.nombre ?? '');
    }
    this.transferError.set('');
  }

  cancelTransfer(): void {
    this.closeTransferForm();
    this.transferMessage.set('');
  }

  private closeTransferForm(): void {
    this.transferProduct.set(null);
    this.transferOrigin.set('');
    this.transferDestination.set('');
    this.transferId.set('');
    this.transferError.set('');
  }

  async saveTransfer(): Promise<void> {
    const product = this.transferProduct();
    const origin = this.transferOrigin();
    const destination = this.transferDestination();
    const quantity = Number(this.transferQuantity());
    if (!product || !origin || !destination || origin === destination) {
      this.transferError.set('Selecciona un almacén de origen y otro de destino.');
      return;
    }
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > this.transferOriginStock) {
      this.transferError.set(`La cantidad debe ser un entero entre 1 y ${this.transferOriginStock}.`);
      return;
    }

    this.saving.set(true);
    this.transferError.set('');
    try {
      const result = await this.repository.transferProduct(product.sku, {
        transferId: this.transferId() || crypto.randomUUID(),
        almacenOrigen: origin,
        almacenDestino: destination,
        cantidad: quantity
      });
      this.inventory.products.update(items => items.map(item => item.sku === result.product.sku ? result.product : item));
      if (result.mongoSynced) {
        this.closeTransferForm();
        this.transferMessage.set(`Traspaso de ${quantity} ${product.unidad} de ${origin} a ${destination} guardado en MongoDB.`);
      } else {
        this.transferId.set(result.transferId);
        this.transferMessage.set(result.message || 'El inventario se movió, pero falta registrar el traspaso en MongoDB. Puedes reintentar sin duplicar el movimiento.');
      }
    } catch (error) {
      this.transferError.set(this.errorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  addWarehouse(): void {
    const name = this.inventory.warehouses().find(item => item.id === this.selectedWarehouse())?.nombre;
    if (!name) {
      this.error.set('Selecciona un almacén registrado.');
      return;
    }
    const exists = this.draft.almacenes.some(item => item.toLocaleLowerCase('es-MX') === name.toLocaleLowerCase('es-MX'));
    if (exists) {
      this.error.set('Este producto ya tiene ese almacén.');
      return;
    }
    this.error.set('');
    this.draft.almacenes.push(name);
    this.draft.existencias[name] = 0;
    this.selectedWarehouse.set('');
  }

  removeWarehouse(name: string): void {
    if ((this.draft.existencias[name] ?? 0) > 0) {
      this.error.set('Primero mueve o ajusta las existencias de este almacén a cero.');
      return;
    }
    this.draft.almacenes = this.draft.almacenes.filter(item => item !== name);
    delete this.draft.existencias[name];
    this.error.set('');
  }

  newProduct(): void {
    Object.assign(this.draft, this.emptyProduct());
    this.selectedWarehouse.set('');
    this.editingSku.set(null);
    this.error.set('');
    this.formOpen.set(true);
  }

  edit(product: Product): void {
    Object.assign(this.draft, product, { almacenes: [...(product.almacenes ?? [])], existencias: { ...(product.existencias ?? {}) } });
    this.selectedWarehouse.set('');
    this.editingSku.set(product.sku);
    this.error.set('');
    this.formOpen.set(true);
  }

  cancel(): void {
    this.formOpen.set(false);
    this.error.set('');
    this.editingSku.set(null);
    this.selectedWarehouse.set('');
    Object.assign(this.draft, this.emptyProduct());
  }

  async save(): Promise<void> {
    if (this.loadError()) {
      this.error.set('Reintenta cargar el catálogo antes de guardar para evitar duplicar un producto.');
      return;
    }
    const sku = this.draft.sku.trim().toLocaleUpperCase('es-MX');
    const name = this.draft.producto.trim();
    const unit = this.draft.unidad.trim();
    if (!sku || !name || !unit) { this.error.set('Completa el SKU, nombre y unidad.'); return; }

    const existencias = Object.fromEntries(this.draft.almacenes.map(name => [name, Number(this.draft.existencias[name] ?? 0)]));
    if (Object.values(existencias).some(value => !Number.isInteger(value) || value < 0)) { this.error.set('Las existencias deben ser enteros iguales o mayores a cero.'); return; }

    const oldSku = this.editingSku();
    if (this.inventory.products().some(item => item.sku.toLocaleUpperCase() === sku && item.sku !== oldSku)) { this.error.set('Ya existe un producto con ese SKU.'); return; }

    const previous = this.inventory.products().find(item => item.sku === oldSku);
    if (previous) {
      const existingStockChanged = previous.almacenes.some(warehouse =>
        Number(existencias[warehouse] ?? 0) !== Number(previous.existencias[warehouse] ?? 0)
      );
      const newWarehouseHasStock = this.draft.almacenes.some(warehouse =>
        !previous.almacenes.includes(warehouse) && Number(existencias[warehouse] ?? 0) > 0
      );
      if (existingStockChanged || newWarehouseHasStock) {
        this.error.set('Para cambiar existencias usa Mover, así queda registrado el traspaso.');
        return;
      }
    }

    const value: Product = {
      ...this.draft,
      sku,
      producto: name,
      unidad: unit,
      existencias,
      almacenes: [...this.draft.almacenes],
      activo: previous?.activo ?? true
    };

    this.saving.set(true);
    this.error.set('');
    try {
      if (oldSku) {
        const saved = await this.repository.update(oldSku, value);
        this.inventory.products.update(items => items.map(item => item.sku === oldSku ? saved : item));
      } else {
        const saved = await this.repository.create(value);
        this.inventory.products.update(items => [...items, saved]);
      }
      this.cancel();
    } catch (error) {
      this.error.set(this.errorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  async toggleActive(product: Product): Promise<void> {
    const active = product.activo === false;
    if (!window.confirm(`¿Quieres ${active ? 'activar' : 'dar de baja'} ${product.sku}?`)) return;

    this.saving.set(true);
    this.error.set('');
    try {
      const saved = await this.repository.setActive(product.sku, active);
      this.inventory.products.update(items => items.map(item => item.sku === product.sku ? saved : item));
    } catch (error) {
      this.error.set(this.errorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  private emptyProduct(): Product {
    return { sku: '', producto: '', unidad: '', almacenes: [], existencias: {}, activo: true };
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'No se pudo completar la operación en Supabase.';
  }
}
