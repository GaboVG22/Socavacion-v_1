# Aplicación de Socavación, Sedimentos y Frontera Móvil

Aplicación web estática para analizar un tramo de río con longitud total y distancia entre secciones editables.

## Qué calcula

- Hidráulica básica por sección: área, radio hidráulico, velocidad, esfuerzo cortante y número de Froude.
- Socavación general mediante Lischtvan-Levediev.
- Transporte de fondo con una formulación simplificada Meyer-Peter Müller.
- Balance entre aporte sólido de entrada y capacidad de transporte.
- Evolución temporal del fondo mediante continuidad sedimentaria simplificada.
- Acorazamiento simplificado: el D50 efectivo puede migrar hacia D84 según la erosión acumulada.
- Frontera móvil con límite de erosión por sección.
- Perfil longitudinal de fondo inicial y final.
- Exportación de resultados CSV y guardado/carga de proyecto JSON.

## Cambiar distancia entre secciones

1. Abra **Datos generales**.
2. Modifique **Distancia entre secciones Δx**.
3. Modifique, si corresponde, **Longitud total del tramo**.
4. Presione **Generar estaciones según Δx** en la pestaña **Secciones y granulometría**.

La aplicación también permite editar manualmente la columna **Estación m**. En ese caso, la simulación calcula la longitud representativa de cada sección usando la distancia real con las secciones vecinas.

## Cómo usar localmente

1. Descomprimir el archivo ZIP.
2. Abrir `index.html` en Chrome, Edge o Firefox.
3. Editar datos generales, secciones, granulometría e hidrograma.
4. Presionar **Calcular modelo**.
5. Exportar resultados en CSV o guardar proyecto JSON.

## Cómo subir a GitHub Pages

1. Crear un repositorio nuevo.
2. Subir todos los archivos de esta carpeta.
3. Ir a **Settings > Pages**.
4. En **Build and deployment**, seleccionar:
   - Source: `Deploy from a branch`
   - Branch: `main`
   - Folder: `/root`
5. Guardar y abrir la URL publicada.

## Archivos

- `index.html`: interfaz principal.
- `styles.css`: diseño visual.
- `app.js`: cálculos y simulación.
- `manifest.json`: instalación tipo PWA.
- `sw.js`: funcionamiento básico sin conexión después de cargar la app.
- `assets/icon.svg`: ícono de la aplicación.

## Advertencia técnica

Esta aplicación es una herramienta conceptual y preliminar. La simulación de frontera móvil es simplificada y no reemplaza HEC-RAS, Iber, Delft3D, SRH-2D u otro modelo hidráulico-sedimentológico calibrado. Para diseño definitivo se deben usar secciones reales, granulometría representativa, hidrogramas oficiales, condiciones de borde y calibración con terreno.
