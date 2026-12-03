import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AuthService } from './auth.service';

@Component({
  selector: 'app-auth', standalone: true,
  imports: [
    FormsModule, 
    MatButtonModule, 
    MatCardModule, 
    MatCheckboxModule, 
    MatFormFieldModule, 
    MatInputModule, 
    RouterLink
  ],
  templateUrl: './auth.component.html',
  styleUrl: './auth.component.scss',
})
export class AuthComponent {
  readonly message = signal('');
  readonly success = signal(false);
  readonly companyInviteCode = signal('');
  email = '';
  password = '';
  remember = false;
  company = '';
  name = '';
  registerEmail = '';
  registerPassword = '';
  confirmation = '';
  inviteCode = '';
  terms = false;

  constructor(readonly auth: AuthService, private readonly router: Router, private readonly route: ActivatedRoute) {}
  get isRegister(): boolean { return this.router.url.startsWith('/registro'); }
  get registeredMessage(): boolean { return this.route.snapshot.queryParamMap.has('registered'); }
  async login(): Promise<void> {
    const error = await this.auth.login(this.email, this.password, this.remember);
    if (error) { this.message.set(error); return; }
    await this.router.navigateByUrl('/inicio');
  }
  async register(): Promise<void> {
    this.companyInviteCode.set('');
    this.success.set(false);
    const result = await this.auth.register({ empresa: this.company, nombre: this.name, correo: this.registerEmail, password: this.registerPassword, confirm: this.confirmation, terms: this.terms, inviteCode: this.inviteCode });
    if (result.error) { this.message.set(result.error); return; }
    this.success.set(true);
    this.companyInviteCode.set(result.inviteCode ?? '');
    this.message.set(result.emailConfirmationRequired ? 'Cuenta creada. Confirma tu correo para iniciar sesión.' : 'Cuenta creada. Ya puedes iniciar sesión.');
  }
}
