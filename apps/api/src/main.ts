import { serve } from './launch'
console.log('Tilikron Terminal  ' + (await serve(true)).url)
