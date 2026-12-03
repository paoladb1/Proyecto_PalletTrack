import { Injectable, signal } from '@angular/core';
import type { User } from '@supabase/supabase-js';
import { InventoryService } from '../data/inventory.service';
import { SupabaseService } from '../data/supabase.service';

export interface UserSession { empresa: string; nombre: string; correo: string; }

export interface RegistrationResult {
  error: string | null;
  inviteCode?: string;
  emailConfirmationRequired?: boolean;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly user = signal<UserSession | null>(null);
  readonly initializationError = signal('');
  private initialization: Promise<void> | null = null;
  private sessionUserId: string | null = null;

  constructor(private readonly supabase: SupabaseService, private readonly inventory: InventoryService) {}

  get authenticated(): boolean { return this.user() !== null; }

  initialize(): Promise<void> {
    if (!this.initialization) {
      this.initialization = this.initializeSession().catch(error => {
        this.initializationError.set(error instanceof Error ? error.message : 'No se pudo iniciar la conexiÃ³n con Supabase.');
        this.initialization = null;
        throw error;
      });
    }
    return this.initialization;
  }

  private async initializeSession(): Promise<void> {
    this.initializationError.set('');
    await this.supabase.initialize();
    const client = this.supabase.client;
    const { data, error } = await client.auth.getSession();
    if (error) throw new Error(`No se pudo recuperar la sesiÃ³n de Supabase: ${error.message}`);
    this.sessionUserId = data.session?.user.id ?? null;
    this.user.set(this.toSession(data.session?.user ?? null));
    client.auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user.id ?? null;
      if (nextUserId !== this.sessionUserId) this.inventory.clear();
      this.sessionUserId = nextUserId;
      this.user.set(this.toSession(session?.user ?? null));
    });
  }

  async login(emailValue: string, password: string, remember: boolean): Promise<string | null> {
    const email = emailValue.trim().toLocaleLowerCase('es-MX');
    if (!email || !password) return 'Completa el correo y la contraseÃ±a.';

    try {
      this.supabase.setRememberSession(remember);
      const { error } = await this.supabase.client.auth.signInWithPassword({ email, password });
      if (!error) return null;
      if (error.code === 'email_not_confirmed') return 'Confirma tu correo antes de iniciar sesiÃ³n.';
      if (error.code === 'invalid_credentials') return 'Correo o contraseÃ±a incorrectos.';
      return `No se pudo iniciar sesiÃ³n: ${error.message}`;
    } catch (error) {
      return this.unexpectedError(error, 'No se pudo conectar con Supabase para iniciar sesiÃ³n');
    }
  }

  async register(input: { 
    empresa: string; 
    nombre: string; 
    correo: string; 
    password: string; 
    confirm: string; 
    terms: boolean; 
    inviteCode: string }): Promise<RegistrationResult> {
    const empresa = input.empresa.trim();
    const nombre = input.nombre.trim();
    const correo = input.correo.trim().toLocaleLowerCase('es-MX');
    const inviteCode = input.inviteCode.trim().toLowerCase();
    if (!empresa || !nombre || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || input.password.length < 8 || input.password !== input.confirm || !input.terms) {
      return { error: 'Revisa los datos, usa una contraseÃ±a de al menos 8 caracteres y acepta los tÃ©rminos.' };
    }

    try {
      const newCompanyInviteCode = inviteCode ? null : this.createInviteCode();
      const { data, error } = await this.supabase.client.auth.signUp({
        email: correo,
        password: input.password,
        options: {
          data: {
            company_name: empresa,
            name: nombre,
            ...(inviteCode ? { company_join_code: inviteCode } : { new_company_invite_code: newCompanyInviteCode })
          }
        }
      });

      if (error) {
        if (inviteCode && error.message.toLowerCase().includes('database error saving new user')) {
          return { error: 'No se pudo validar el código de invitación. Comprueba que pertenezca a una empresa existente; si estás creando una empresa nueva, deja ese campo vacío.' };
        }
        return { error: `No se pudo crear la cuenta: ${error.message}` };
      }
      return {
        error: null,
        inviteCode: newCompanyInviteCode ?? undefined,
        emailConfirmationRequired: !data.session
      };
    } catch (error) {
      return { error: this.unexpectedError(error, 'No se pudo conectar con Supabase para crear la cuenta') };
    }
  }

  async logout(): Promise<void> {
    const { error } = await this.supabase.client.auth.signOut();
    if (error) throw new Error(`No se pudo cerrar la sesión: ${error.message}`);
    this.sessionUserId = null;
    this.inventory.clear();
    this.user.set(null);
  }

  async updateCompany(name: string): Promise<void> {
    const { data, error } = await this.supabase.client.auth.updateUser({ data: { company_name: name } });
    if (error) throw new Error(`No se pudo actualizar la empresa: ${error.message}`);
    this.user.set(this.toSession(data.user));
  }

  private toSession(user: User | null): UserSession | null {
    if (!user) return null;
    const metadata = user.user_metadata;
    return {
      empresa: typeof metadata['company_name'] === 'string' ? metadata['company_name'] : '',
      nombre: typeof metadata['name'] === 'string' ? metadata['name'] : '',
      correo: user.email ?? ''
    };
  }

  private createInviteCode(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  private unexpectedError(error: unknown, context: string): string {
    if (error instanceof Error && error.message) return `${context}: ${error.message}`;
    return `${context}. Verifica tu conexión e inténtalo de nuevo.`;
  }
}
