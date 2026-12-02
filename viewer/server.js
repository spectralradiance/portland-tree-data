// Serves the built viewer (dist/) and the pipeline outputs under /data.
// Only files the viewer reads are exposed, so data/input and anything else
// in data/ never leave the machine.
const express = require('express');
const compression = require('compression');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const OUT_DIR = path.join(__dirname, '..', 'data', 'output');
const DIST_DIR = path.join(__dirname, 'dist');

const DATA_FILES = {
    'trees.csv': 'text/csv; charset=utf-8',
    'species.csv': 'text/csv; charset=utf-8',
    'neighborhoods.csv': 'text/csv; charset=utf-8',
    'heritage_trees.csv': 'text/csv; charset=utf-8',
    'output_schema.csv': 'text/csv; charset=utf-8',
    'neighborhoods.geojson': 'application/geo+json',
    'statistics.json': 'application/json',
    'source_downloads.json': 'application/json',
};

// trees.csv is ~33 MB; gzip brings it to a few MB.
app.use(compression());

app.get('/data/:file', (req, res) => {
    const contentType = DATA_FILES[req.params.file];
    if (!contentType) return res.status(404).send('Unknown data file.');
    const filePath = path.join(OUT_DIR, req.params.file);
    if (!fs.existsSync(filePath)) {
        return res.status(404).send(`${req.params.file} not found. Run python tree_data_pipeline.py first.`);
    }
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-cache');
    fs.createReadStream(filePath).pipe(res);
});

app.use(express.static(DIST_DIR));
app.get('*', (req, res, next) => {
    const index = path.join(DIST_DIR, 'index.html');
    if (!fs.existsSync(index)) return next();
    res.sendFile(index);
});

app.listen(PORT, () => {
    console.log(`Portland tree viewer on http://localhost:${PORT}`);
});
