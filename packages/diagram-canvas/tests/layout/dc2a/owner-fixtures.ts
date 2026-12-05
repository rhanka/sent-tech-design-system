import { readFileSync, readdirSync } from 'node:fs';
import { ownerFixtureInput, type OwnerFixture } from '../../../test-support/ownerFixtureInput.js';
export type { OwnerFixture } from '../../../test-support/ownerFixtureInput.js';
const folder = new URL('./fixtures/owner/',import.meta.url);
const filePath = (url:URL) => decodeURIComponent(url.pathname).replace(/^\/@fs(?=\/)/, '');
export const ownerFixtureNames = () => readdirSync(filePath(folder)).filter(name=>name.endsWith('.json')).map(name=>name.slice(0,-5));
export function ownerFixture(name:string):OwnerFixture { return JSON.parse(readFileSync(filePath(new URL('./fixtures/owner/'+name+'.json',import.meta.url)),'utf8')); }
export function ownerInput(name:string, folded?:boolean) { return ownerFixtureInput(ownerFixture(name), name, folded); }
