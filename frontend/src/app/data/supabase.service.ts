import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

interface SupabaseConfig {
  url: string;
  publishableKey: string;
  productTable: string;
}

@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private instance: SupabaseClient | null = null;
  private table = '';
  private rememberSession = true;

  async initialize(): Promise<void> {
    const response = await fetch('/api/config');
    if (!response.ok) {
      if (response.status === 500) {
        throw new Error('No responde el servidor API del puerto 3001. Inicia npm.cmd run start:server desde la carpeta raíz, en otra terminal.');
      }
      throw new Error(`El servidor API devolvió HTTP ${response.status} al cargar la configuración de Supabase.`);
    }

    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('El puerto 3001 está atendido por un servidor anterior que devuelve HTML. Detén ese proceso y ejecuta npm.cmd run start:server desde la carpeta raíz del proyecto.');
    }

    const config = await response.json() as Partial<SupabaseConfig>;
    if (typeof config.url !== 'string' || typeof config.publishableKey !== 'string' || typeof config.productTable !== 'string') {
      throw new Error('La configuración de Supabase está incompleta.');
    }

    this.instance = createClient(config.url, config.publishableKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
        storage: {
          getItem: key => localStorage.getItem(key) ?? sessionStorage.getItem(key),
          setItem: (key, value) => {
            const target = this.rememberSession ? localStorage : sessionStorage;
            const other = this.rememberSession ? sessionStorage : localStorage;
            other.removeItem(key);
            target.setItem(key, value);
          },
          removeItem: key => {
            localStorage.removeItem(key);
            sessionStorage.removeItem(key);
          }
        }
      }
    });
    this.table = config.productTable;
  }

  setRememberSession(remember: boolean): void {
    this.rememberSession = remember;
  }

  get client(): SupabaseClient {
    if (!this.instance) throw new Error('El cliente de Supabase no está inicializado.');
    return this.instance;
  }

  get productTable(): string {
    if (!this.table) throw new Error('La tabla de productos no está configurada.');
    return this.table;
  }
}
