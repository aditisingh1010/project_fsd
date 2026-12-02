import { BedDouble, BookOpen, BriefcaseBusiness, Bus, Pill, Printer, Scissors, Shirt, ShoppingBasket, Utensils, Wrench } from 'lucide-react';
import { useState } from 'react';

const categoryIllustrations = {
  pg: { Icon: BedDouble, label: 'Stay', style: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100' },
  food: { Icon: Utensils, label: 'Food', style: 'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-100' },
  fix: { Icon: Wrench, label: 'Repairs', style: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-100' },
  study: { Icon: BookOpen, label: 'Study', style: 'bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-100' },
  essentials: { Icon: Printer, label: 'Print & essentials', style: 'bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-100' },
  laundry: { Icon: Shirt, label: 'Laundry', style: 'bg-cyan-100 text-cyan-900 dark:bg-cyan-950 dark:text-cyan-100' },
  groceries: { Icon: ShoppingBasket, label: 'Groceries', style: 'bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-100' },
  medical: { Icon: Pill, label: 'Medical store', style: 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-100' },
  stationery: { Icon: Printer, label: 'Stationery', style: 'bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-100' },
  salons: { Icon: Scissors, label: 'Salon', style: 'bg-pink-100 text-pink-900 dark:bg-pink-950 dark:text-pink-100' },
  student_services: { Icon: BriefcaseBusiness, label: 'Student services', style: 'bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-100' },
  travel: { Icon: Bus, label: 'Travel', style: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100' }
};

function isIllustrativeImage(image) {
  return !image || image.startsWith('/places/');
}

export default function ListingImage({ listing, className = '' }) {
  const [failedImage, setFailedImage] = useState('');
  const image = typeof listing.image === 'string' ? listing.image : '';
  const illustration = categoryIllustrations[listing.category] || categoryIllustrations.essentials;
  const showIllustration = isIllustrativeImage(image) || failedImage === image;

  if (showIllustration) {
    const { Icon, label, style } = illustration;
    return (
      <div
        className={`relative flex items-center justify-center overflow-hidden ${style} ${className}`}
        role="img"
        aria-label={`${listing.title}: illustrative ${label.toLowerCase()} image`}
      >
        <div className="flex flex-col items-center gap-2">
          <Icon className="h-10 w-10" aria-hidden="true" />
          <span className="text-[10px] font-extrabold uppercase tracking-wider">{label}</span>
        </div>
        <span className="absolute bottom-2 right-2 border border-current/30 bg-paper/80 px-2 py-1 text-[9px] font-extrabold uppercase tracking-wide">
          Illustrative image
        </span>
      </div>
    );
  }

  return (
    <div className={`overflow-hidden bg-slate-100 dark:bg-slate-900 ${className}`}>
      <img
        src={image}
        alt={`${listing.title} listing photo`}
        className="h-full w-full object-cover"
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailedImage(image)}
      />
    </div>
  );
}
