module.exports = {
      darkMode: ['class', '[data-theme="dark"]'],
      content: ['./wwwroot/index.html', './wwwroot/*.js'],
      theme: {
        extend: {
          fontFamily: {
            sans: ['"Inter"', 'system-ui', 'sans-serif'],
            serif: ['"Playfair Display"', 'Georgia', 'serif'],
            display: ['"Playfair Display"', 'Georgia', 'serif'],
            mono: ['ui-monospace', 'Consolas', 'monospace'],
          },
          colors: {
            canvas: 'var(--bg-canvas)',
            surface: 'var(--bg-surface)',
            elevated: 'var(--bg-elevated)',
            borderSubtle: 'var(--border-subtle)',
            textPrimary: 'var(--text-primary)',
            textSecondary: 'var(--text-secondary)',
            brand: {
              700: 'var(--accent-primary)',
              800: 'var(--accent-hover)',
            },
            bonus: 'var(--accent-bonus)',
          }
        }
      }
    }
