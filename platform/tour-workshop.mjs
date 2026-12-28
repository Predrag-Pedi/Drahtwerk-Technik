// Only the workshop editor is mounted in the exercise, never portal account management.
import {mountWorkshopEditor} from './workshop-editor.mjs';

const root=document.getElementById('main');
root.innerHTML='<h1>Werkstattvorlagen</h1><div id="workshopEditor"></div>';
mountWorkshopEditor(root.querySelector('#workshopEditor'));
