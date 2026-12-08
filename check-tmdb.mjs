import {createTMDB} from './game.mjs';
const api=createTMDB(process.env.TMDB_API_KEY?.trim() || process.env.TMDB_READ_TOKEN);
try {
 const movie=await api('/movie/11');
 if(!movie.id || !movie.title)throw new Error('TMDB did not return the expected movie data.');
 console.log(`TMDB connection successful! Retrieved: ${movie.title}`);
} catch(error){console.error(error.message);process.exitCode=1;}
