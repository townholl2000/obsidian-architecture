import type { Metadata } from 'next';
import './globals.css';
export const metadata:Metadata={title:'Obsidian — архитектурная студия',description:'Архитектурный ко-пилот: скетчи и 3D-модели, ИИ-визуализация и спецификация реальных материалов с нормативными источниками.',icons:{icon:'/favicon.svg'}};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>){return <html lang="ru"><body>{children}</body></html>}
