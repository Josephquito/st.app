import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-mi-negocio-page',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './mi-negocio.page.html',
  styleUrls: ['./mi-negocio.page.css'],
})
export class MiNegocioPage {}
