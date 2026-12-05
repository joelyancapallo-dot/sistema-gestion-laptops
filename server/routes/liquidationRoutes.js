const express = require('express');
const router = express.Router();
const LiquidationService = require('../services/liquidationService');

// Listar campañas de liquidación con sus unidades y estados (Solo Administrador/Propietario)
router.get('/', async (req, res) => {
  try {
    const liquidations = await LiquidationService.listLiquidations();
    res.json(liquidations);
  } catch (err) {
    console.error('Error listando liquidaciones:', err);
    res.status(500).json({ error: 'Error al consultar las liquidaciones.' });
  }
});

// Listar equipos del inventario elegibles para liquidación (Solo Administrador/Propietario)
router.get('/eligible', async (req, res) => {
  try {
    const laptops = await LiquidationService.getEligibleLaptops();
    res.json({
      peruToday: LiquidationService.getPeruToday(),
      laptops
    });
  } catch (err) {
    console.error('Error consultando equipos elegibles:', err);
    res.status(500).json({ error: 'Error al consultar laptops elegibles.' });
  }
});

// Crear una nueva campaña de liquidación manual (Por fechas o Hasta vender cada equipo)
router.post('/', async (req, res) => {
  try {
    const result = await LiquidationService.createLiquidation(req.body, req.user);
    res.status(201).json(result);
  } catch (err) {
    console.error('Error creando liquidación:', err.message);
    res.status(400).json({ error: err.message });
  }
});

// Retirar una unidad específica de una liquidación
router.delete('/:id/items/:laptopId', async (req, res) => {
  try {
    const { id, laptopId } = req.params;
    const result = await LiquidationService.removeLaptopFromLiquidation(id, laptopId, req.user);
    res.json(result);
  } catch (err) {
    console.error('Error retirando unidad de liquidación:', err.message);
    res.status(400).json({ error: err.message });
  }
});

// Finalizar toda la campaña manualmente
router.post('/:id/finalize', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await LiquidationService.finalizeLiquidation(id, req.user);
    res.json(result);
  } catch (err) {
    console.error('Error finalizando liquidación:', err.message);
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
