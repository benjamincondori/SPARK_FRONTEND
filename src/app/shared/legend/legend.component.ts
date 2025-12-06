import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';

@Component({
  selector: 'app-legend',
  imports: [CommonModule],
  templateUrl: './legend.component.html',
  styleUrl: './legend.component.css'
})
export class LegendComponent {

  legend = [
    { label: 'Alta', color: '#28a745' },
    { label: 'Media', color: '#ffc107' },
    { label: 'Baja', color: '#dc3545' },
  ];
  
}
