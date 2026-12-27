const express = require('express');
const router = express.Router();
const BlockService = require('../services/blockService');

// Listar todos los bloques de compra y seguimiento de ventas por distribuidor (Solo Admin)
router.get('/', async (req, res) => {
  try {
    const data = await BlockService.listBlocks();
    res.json({
      peruToday: BlockService.getPeruToday(),
      ...data
    });
  } catch (err) {
    console.error('Error listando bloques de compra:', err);
    res.status(500).json({ error: 'Error al consultar los bloques de compra.' });
  }
});

// Listar laptops ingresadas disponibles para agrupar o reasignar
router.get('/laptops', async (req, res) => {
  try {
    const laptops = await BlockService.getAssignableLaptops();
    res.json({
      peruToday: BlockService.getPeruToday(),
      laptops
    });
  } catch (err) {
    console.error('Error consultando laptops para bloques:', err);
    res.status(500).json({ error: 'Error al consultar laptops del inventario.' });
  }
});

// Crear un nuevo bloque y agrupar laptops seleccionadas
router.post('/', async (req, res) => {
  try {
    const result = await BlockService.createBlock(req.body, req.user);
    res.status(201).json(result);
  } catch (err) {
    console.error('Error creando bloque de compra:', err.message);
    res.status(400).json({ error: err.message });
  }
});

// Editar metadatos de un bloque (nombre, distribuidor, fecha, notas)
router.put('/:id', async (req, res) => {
  try {
    const result = await BlockService.updateBlock(req.params.id, req.body, req.user);
    res.json(result);
  } catch (err) {
    console.error('Error actualizando bloque de compra:', err.message);
    res.status(400).json({ error: err.message });
  }
});

// Agregar más laptops ingresadas a un bloque existente
router.post('/:id/laptops', async (req, res) => {
  try {
    const result = await BlockService.addLaptopsToBlock(
      req.params.id,
      req.body.laptop_ids,
      Boolean(req.body.reasignar_existentes),
      req.user
    );
    res.json(result);
  } catch (err) {
    console.error('Error agregando laptops al bloque:', err.message);
    res.status(400).json({ error: err.message });
  }
});

// Quitar una laptop del bloque (no elimina el equipo del catálogo)
router.delete('/:id/laptops/:laptopId', async (req, res) => {
  try {
    const result = await BlockService.removeLaptopFromBlock(req.params.id, req.params.laptopId, req.user);
    res.json(result);
  } catch (err) {
    console.error('Error retirando laptop del bloque:', err.message);
    res.status(400).json({ error: err.message });
  }
});

// Eliminar un bloque (deja sus laptops sin agrupar)
router.delete('/:id', async (req, res) => {
  try {
    const result = await BlockService.deleteBlock(req.params.id, req.user);
    res.json(result);
  } catch (err) {
    console.error('Error eliminando bloque de compra:', err.message);
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
