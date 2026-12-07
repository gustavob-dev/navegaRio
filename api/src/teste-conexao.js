import { conectar, desconectar, col } from './db.js';

const db = await conectar();
console.log('ping:', await db.command({ ping: 1 }));
console.log('escrita do perfil q4:', col(db, 'alertas', 'q4').writeConcern);
await desconectar();