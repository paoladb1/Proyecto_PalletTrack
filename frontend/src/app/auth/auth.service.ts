import { Injectable, signal } from '@angular/core';

export interface UserAccount { empresa: string; nombre: string; correo: string; password: string; }
export type UserSession = Omit<UserAccount, 'password'>;

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly user = signal<UserSession | null>(this.readSession());
  get authenticated(): boolean { return this.user() !== null; }

  async login(emailValue: string, password: string, remember: boolean): Promise<string | null> {
    const email = emailValue.trim().toLocaleLowerCase('es-MX');
    if (!email || !password) return 'Completa el correo y la contraseña.';
    try {
      const found = this.readUsers().find(user => user.correo === email);
      if (!found || found.password !== await this.hash(password)) return 'Correo o contraseña incorrectos.';
      const session: UserSession = { empresa: found.empresa, nombre: found.nombre, correo: found.correo };
      localStorage.removeItem('sesion'); sessionStorage.removeItem('sesion');
      (remember ? localStorage : sessionStorage).setItem('sesion', JSON.stringify(session)); this.user.set(session);
      return null;
    } catch { return 'No se pudo iniciar sesión en este navegador.'; }
  }

  async register(input: { empresa: string; nombre: string; correo: string; password: string; confirm: string; terms: boolean }): Promise<string | null> {
    const empresa = input.empresa.trim(); const nombre = input.nombre.trim(); const correo = input.correo.trim().toLocaleLowerCase('es-MX');
    if (!empresa || !nombre || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || input.password.length < 8 || input.password !== input.confirm || !input.terms) return 'Revisa los datos, usa una contraseña de al menos 8 caracteres y acepta los términos.';
    const users = this.readUsers();
    if (users.some(user => user.correo === correo)) return 'Este correo ya está registrado.';
    try {
      users.push({ empresa, nombre, correo, password: await this.hash(input.password) });
      localStorage.setItem('usuarios', JSON.stringify(users));
      localStorage.setItem('datosEmpresa', JSON.stringify({ nombre: empresa, rfc: '', correo, telefono: '', direccion: '' }));
      return null;
    } catch { return 'No se pudo guardar la cuenta en este navegador.'; }
  }

  logout(): void { localStorage.removeItem('sesion'); sessionStorage.removeItem('sesion'); this.user.set(null); }
  updateCompany(name: string): void {
    const user = this.user(); if (!user) return;
    const updated = { ...user, empresa: name };
    const storage = localStorage.getItem('sesion') ? localStorage : sessionStorage;
    storage.setItem('sesion', JSON.stringify(updated)); this.user.set(updated);
  }
  private readUsers(): UserAccount[] {
    try { const value: unknown = JSON.parse(localStorage.getItem('usuarios') || '[]'); return Array.isArray(value) ? value as UserAccount[] : []; }
    catch { return []; }
  }
  private readSession(): UserSession | null {
    try { const saved = localStorage.getItem('sesion') || sessionStorage.getItem('sesion'); return saved ? JSON.parse(saved) as UserSession : null; }
    catch { return null; }
  }
  private async hash(value: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }
}
