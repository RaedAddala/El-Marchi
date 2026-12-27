import { Component } from '@angular/core';

@Component({
  selector: 'app-skeleton',
  host: {
    class: 'block animate-pulse-soft rounded-control bg-tint',
    'aria-hidden': 'true',
  },
  template: '',
})
export class Skeleton {}
