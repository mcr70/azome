import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '@services/azome/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'] 
})
export class LoginComponent {
  constructor(public auth: AuthService) {}
}