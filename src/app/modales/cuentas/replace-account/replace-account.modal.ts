import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  StreamingAccountsService,
  StreamingAccountDTO,
} from '../../../services/streaming-accounts.service';
import { parseApiError } from '../../../utils/error.utils';

/**
 * Reemplazo de credenciales: el proveedor entregó otro correo/clave para la misma cuenta.
 * No cambia fechas, costo ni perfiles; deja constancia del cambio (distinto de "Editar").
 */
@Component({
  selector: 'app-replace-account-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './replace-account.modal.html',
})
export class ReplaceAccountModal implements OnChanges {
  private api = inject(StreamingAccountsService);

  @Input() open = false;
  @Input() account: StreamingAccountDTO | null = null;

  @Output() close = new EventEmitter<void>();
  /** La cuenta ya actualizada, para que la tabla cambie solo esa fila. */
  @Output() replaced = new EventEmitter<StreamingAccountDTO>();

  loading = false;
  errorMessage = '';
  email = '';
  password = '';
  note = '';
  private wasOpen = false;

  ngOnChanges(_: SimpleChanges) {
    if (this.open && !this.wasOpen) {
      this.errorMessage = '';
      this.loading = false;
      this.email = '';
      this.password = '';
      this.note = '';
    }
    this.wasOpen = this.open;
  }

  get canSubmit() {
    return !this.loading && this.email.trim().length >= 3 && !!this.password;
  }

  get unchanged() {
    return (
      !!this.account &&
      this.email.trim() === this.account.email &&
      this.password === this.account.password
    );
  }

  onClose() {
    if (this.loading) return;
    this.close.emit();
  }

  async submit() {
    if (!this.account || !this.canSubmit) return;
    if (this.unchanged) {
      this.errorMessage = 'Las credenciales nuevas son iguales a las actuales.';
      return;
    }
    this.loading = true;
    this.errorMessage = '';
    try {
      const fresh = await this.api.replaceCredentials(this.account.id, {
        email: this.email.trim(),
        password: this.password,
        note: this.note.trim() || undefined,
      });
      this.replaced.emit(fresh);
      this.loading = false;
      this.close.emit();
    } catch (e) {
      this.errorMessage = parseApiError(e);
      this.loading = false;
    }
  }
}
