import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AuthService } from '../auth/auth.service';
import { CompanyData, InventoryService } from '../data/inventory.service';

@Component({ selector: 'app-company', standalone: true, imports: [FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatInputModule], templateUrl: './company.component.html', styleUrl: './company.component.scss' })
export class CompanyComponent implements OnInit {
  readonly message = signal('');
  readonly data: CompanyData;
  constructor(readonly inventory: InventoryService, readonly auth: AuthService) {
    this.data = { ...inventory.company(), nombre: inventory.company().nombre || auth.user()?.empresa || '', correo: inventory.company().correo || auth.user()?.correo || '' };
  }
  async ngOnInit(): Promise<void> {
    try {
      await this.inventory.loadAll();
      Object.assign(this.data, this.inventory.company());
    } catch (error) {
      this.message.set(error instanceof Error ? error.message : 'No se pudieron cargar los datos de la empresa.');
    }
  }
  async save(): Promise<void> {
    const name = this.data.nombre.trim();
    if (!name) { this.message.set('El nombre de la empresa es obligatorio.'); return; }
    const value = { ...this.data, nombre: name };
    try {
      await this.inventory.saveCompany(value);
      await this.auth.updateCompany(name);
      this.message.set('La información de la empresa se guardó correctamente.');
    } catch (error) {
      this.message.set(error instanceof Error ? error.message : 'No se pudo actualizar la empresa.');
    }
  }
  reset(): void { Object.assign(this.data, this.inventory.company()); this.message.set(''); }
}
