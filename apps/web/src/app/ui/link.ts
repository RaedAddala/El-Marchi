import { Directive } from '@angular/core';

@Directive({
  selector: 'a[appLink]',
  host: { class: 'font-medium text-action underline underline-offset-4 hover:text-action-strong' },
})
export class Link {}
